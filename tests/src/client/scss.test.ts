import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import fs from "fs";
import os from "os";
import path from "path";
import { ScssBundler } from "@client/scss";

// scss.ts filters by the real config's scss.include/exclude ("app-src" /
// "node_modules", from this repo's actual app.config.ts). Rather than
// mocking that config, each test points ScssBundler's rootDir at a fresh
// temp dir containing an "app-src" subfolder — contains() does plain
// substring matching, so anything with "app-src" anywhere in its path
// satisfies the real include filter without touching source. Deliberately
// NOT using process.chdir(): that's global OS process state, and it raced
// against other test files' module loads when the whole suite ran
// together (confirmed: caused a real "Cannot access 'config' before
// initialization" error), since bun test runs files concurrently even
// under --isolate (which only isolates the JS global object, not cwd).
let tmpDir: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "scss-test-"));
  fs.mkdirSync(path.join(tmpDir, "app-src"), { recursive: true });
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function writeScss(relPath: string, content: string) {
  const full = path.join(tmpDir, "app-src", relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
}

describe("ScssBundler", () => {
  test("compiles a single scss file", () => {
    writeScss("a.scss", "body { color: red; }");
    const bundler = new ScssBundler(tmpDir);
    expect(bundler.getCSSBundle()).toContain("color: red");
  });

  test("concatenates multiple scss files", () => {
    writeScss("a.scss", "body { color: red; }");
    writeScss("b.scss", ".x { color: blue; }");
    const bundler = new ScssBundler(tmpDir);
    const css = bundler.getCSSBundle();
    expect(css).toContain("color: red");
    expect(css).toContain("color: blue");
  });

  test("variable/mixin files are loaded before other files (sorted first)", () => {
    // Files are concatenated into one flat sass source in file order (no
    // @use — that's a file-based import, incompatible with concatenation),
    // so a plain global $variable defined in _vars.scss only resolves in
    // z-page.scss if _vars.scss is sorted ahead of it.
    writeScss("z-page.scss", ".thing { color: $brand; }");
    writeScss("_vars.scss", "$brand: #123456;");
    const bundler = new ScssBundler(tmpDir);
    const css = bundler.getCSSBundle();
    expect(css).toContain("#123456");
  });

  test("files matching the exclude pattern are skipped", () => {
    // Nest a real node_modules-named dir under app-src so it matches the
    // real project's include ("app-src") but should still be filtered by
    // exclude ("node_modules"), which is checked before include.
    writeScss("node_modules/vendor.scss", "body { color: green; }");
    writeScss("a.scss", "body { color: red; }");
    const bundler = new ScssBundler(tmpDir);
    const css = bundler.getCSSBundle();
    expect(css).not.toContain("color: green");
    expect(css).toContain("color: red");
  });

  test("no matching scss files compiles to empty/near-empty output without throwing", () => {
    const bundler = new ScssBundler(tmpDir);
    expect(() => bundler.getCSSBundle()).not.toThrow();
    expect(bundler.getCSSBundle().trim()).toBe("");
  });

  test("a scss compile error is caught and returned as a CSS comment, not thrown", () => {
    writeScss("broken.scss", "body { color: ;;;; not valid scss !! ");
    const bundler = new ScssBundler(tmpDir);
    expect(() => bundler.getCSSBundle()).not.toThrow();
    expect(bundler.getCSSBundle()).toContain("/* Bundler error");
  });

  test("repeated calls within the recheck window return the cached bundle, even if a file changed", () => {
    writeScss("a.scss", "body { color: red; }");
    const bundler = new ScssBundler(tmpDir);
    const first = bundler.getCSSBundle();
    expect(first).toContain("color: red");

    writeScss("a.scss", "body { color: blue; }");
    const second = bundler.getCSSBundle(); // still within RECHECK_INTERVAL_MS
    expect(second).toBe(first);
    expect(second).toContain("color: red");
  });

  test("bundle refreshes once the recheck window elapses and the file actually changed", async () => {
    writeScss("a.scss", "body { color: red; }");
    const bundler = new ScssBundler(tmpDir);
    expect(bundler.getCSSBundle()).toContain("color: red");

    writeScss("a.scss", "body { color: blue; }");
    await Bun.sleep(1100); // past RECHECK_INTERVAL_MS (1000ms)

    const updated = bundler.getCSSBundle();
    expect(updated).toContain("color: blue");
    expect(updated).not.toContain("color: red");
  }, 5000);

  test("two independent instances don't share cached state", () => {
    writeScss("a.scss", "body { color: red; }");
    const first = new ScssBundler(tmpDir);
    expect(first.getCSSBundle()).toContain("color: red");

    writeScss("b.scss", ".y { color: purple; }");
    const second = new ScssBundler(tmpDir); // fresh instance, lastCheck = -1, scans immediately
    expect(second.getCSSBundle()).toContain("color: purple");
  });
});
