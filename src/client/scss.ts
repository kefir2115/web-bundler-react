import { config } from "@constants/values";
import fs from "fs";
import path from "path";
import * as sass from "sass";

const RECHECK_INTERVAL_MS = 1000;

export class ScssBundler {
  private bundledString: string | undefined;
  private lastUpdate: bigint = -1n;
  private lastCheck = -1;
  // Overridable only so tests can point at an isolated temp dir instead of
  // mutating process.cwd() — chdir() is global process state, unsafe under
  // bun test's cross-file concurrency (confirmed: caused a real
  // "Cannot access 'config' before initialization" race against other
  // files' module loads when the whole suite ran together).
  private rootDir: string;

  constructor(rootDir: string = process.cwd()) {
    this.rootDir = rootDir;
    this.getCSSBundle();
  }

  getCSSBundle() {
    const now = Date.now();
    // ponytail: skip the fs walk+stat if we checked recently, upgrade to fs.watch if polling shows up in profiling
    if (this.bundledString !== undefined && now - this.lastCheck < RECHECK_INTERVAL_MS) {
      return this.bundledString;
    }
    this.lastCheck = now;

    const files = getAllScssFiles(this.rootDir);
    const newest = files.reduce((max, file) => {
      const stat = fs.statSync(path.resolve(file.parentPath, file.name), { bigint: true });
      return stat.mtimeNs > max ? stat.mtimeNs : max;
    }, -1n);

    // bundledString !== undefined (not just truthy) so a legitimately-empty
    // compiled output doesn't look like "no cache yet" on every call.
    if (this.bundledString !== undefined && newest <= this.lastUpdate) {
      return this.bundledString;
    }
    this.lastUpdate = newest;

    const str = files.reduce((prev, current) => {
      const filePath = path.resolve(current.parentPath, current.name);
      const data = fs.readFileSync(filePath, "utf-8");

      return prev + `/* ${current.parentPath}/${current.name} */\n${data}\n`;
    }, "");

    try {
      return (this.bundledString = sass.compileString(str, {
        style: "expanded",
        // getAllScssFiles below only concatenates entry files (partials —
        // "_name.scss" — are deliberately excluded from the raw dump), so an
        // entry that wants a partial's variables/mixins reaches them with a
        // real `@use "name"`/`@forward "name"`, resolved against these
        // directories the same way Dart Sass resolves any load-path-relative
        // module (searched for as "name.scss" or "_name.scss"). A relative
        // `@use "./foo"` still won't resolve — the concatenated blob has no
        // file URL of its own for "./" to be relative to — but a bare
        // `@use "name"` naming a partial under scss.include works.
        loadPaths: config.scss.include.map((dir) => path.resolve(this.rootDir, dir)),
      }).css);
    } catch (error) {
      console.error("[scss] compile failed:", error);
      return (this.bundledString = `/* Bundler error ${error} */`);
    }
  }
}

// Only entry files (no leading "_") end up in the raw-concatenated blob.
// Partials ("_name.scss" — Sass's own convention for "not meant to be
// compiled on its own") are skipped here entirely: dumping a partial's raw
// content into the same flat blob it's also reachable from via `@use` is
// exactly what produces Dart Sass's "this module and the new module both
// define a variable/mixin" error (confirmed directly) — the partial's
// members would exist twice in the same scope, once from the bare dump and
// once from the module import. Left resolvable on disk for loadPaths
// (above) to find via `@use`/`@forward` instead.
function getAllScssFiles(rootDir: string) {
  const results: fs.Dirent[] = [];

  function walk(dir: string) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);

      if (contains(fullPath, config.scss.exclude)) continue;

      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (
        entry.name.endsWith(".scss") &&
        !entry.name.startsWith("_") &&
        contains(fullPath, config.scss.include)
      ) {
        results.push(entry);
      }
    }
  }

  walk(rootDir);

  // Among entry files, one named like a variables/mixins/reset file still
  // sorts first — same bare-global-concat behavior as before for entries
  // that don't opt into @use, just no longer extended to partials (see
  // above). "reset" belongs in this list for the same reason variables do:
  // a CSS reset only works as a *base* layer — it has to load before
  // anything it's meant to be overridden by (e.g. an entry's own
  // `#root { background: ... }` beating the reset's `background: unset`),
  // not merely before it alphabetically. Losing this rule is exactly what
  // silently broke #root's background the one time this stopped being true
  // (app-src/scss/reset.scss sorted after app-src/pages/App.scss
  // alphabetically, so its `unset` won the cascade).
  return results.sort((a, b) => {
    const isAConfig = a.name.includes("variable") || a.name.includes("mixin") || a.name.includes("reset");
    const isBConfig = b.name.includes("variable") || b.name.includes("mixin") || b.name.includes("reset");

    if (isAConfig && !isBConfig) return -1;
    if (!isAConfig && isBConfig) return 1;
    return a.name.localeCompare(b.name);
  });
}

function contains(target: string, strings: string[]) {
  return strings.some((string) => target.includes(string));
}
