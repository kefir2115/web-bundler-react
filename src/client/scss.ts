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
      }).css);
    } catch (error) {
      console.error("[scss] compile failed:", error);
      return (this.bundledString = `/* Bundler error ${error} */`);
    }
  }
}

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
        contains(fullPath, config.scss.include)
      ) {
        results.push(entry);
      }
    }
  }

  walk(rootDir);

  return results.sort((a, b) => {
    const isAConfig =
      a.name.startsWith("_") ||
      a.name.includes("variable") ||
      a.name.includes("mixin");
    const isBConfig =
      b.name.startsWith("_") ||
      b.name.includes("variable") ||
      b.name.includes("mixin");

    if (isAConfig && !isBConfig) return -1;
    if (!isAConfig && isBConfig) return 1;
    return a.name.localeCompare(b.name);
  });
}

function contains(target: string, strings: string[]) {
  return strings.some((string) => target.includes(string));
}
