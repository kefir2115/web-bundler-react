import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import fs from "fs";
import os from "os";
import path from "path";
import { FileWatcher } from "@utils/watcher";

let tmpDir: string;
let watcher: FileWatcher;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "watcher-test-"));
  watcher = new FileWatcher(tmpDir);
});

afterEach(() => {
  watcher.stopWatching();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function waitForCallback<T>(
  register: (cb: (params: T) => void) => void,
  timeoutMs = 3000,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timed out waiting for fs event")), timeoutMs);
    register((params) => {
      clearTimeout(timer);
      resolve(params);
    });
  });
}

describe("FileWatcher", () => {
  test("fires the callback with parsed name/extension on file change", async () => {
    const eventPromise = waitForCallback<{ name: string; extension?: string }>((cb) =>
      watcher.watchForFileChanges(cb),
    );
    await Bun.sleep(50); // let fs.watch attach before the write
    fs.writeFileSync(path.join(tmpDir, "styles.scss"), "body {}");

    const params = await eventPromise;
    expect(params.name).toBe("styles");
    expect(params.extension).toBe("scss");
  });

  test("a filename with multiple dots keeps everything but the last as the name", async () => {
    const eventPromise = waitForCallback<{ name: string; extension?: string }>((cb) =>
      watcher.watchForFileChanges(cb),
    );
    await Bun.sleep(50);
    fs.writeFileSync(path.join(tmpDir, "App.test.tsx"), "");

    const params = await eventPromise;
    expect(params.name).toBe("App.test");
    expect(params.extension).toBe("tsx");
  });

  test("a filename with no extension is parsed with the whole name as 'extension' and an empty name", async () => {
    // Documents current (arguably surprising) behavior of the
    // fileName.split(".").reverse() destructure for extensionless files —
    // not asserting this is desirable, just pinning it down.
    const eventPromise = waitForCallback<{ name: string; extension?: string }>((cb) =>
      watcher.watchForFileChanges(cb),
    );
    await Bun.sleep(50);
    fs.writeFileSync(path.join(tmpDir, "Makefile"), "");

    const params = await eventPromise;
    expect(params.extension).toBe("Makefile");
    expect(params.name).toBe("");
  });

  test("changes inside an ignored directory do not trigger the callback", async () => {
    fs.mkdirSync(path.join(tmpDir, "node_modules"));
    let fired = false;
    watcher.watchForFileChanges(() => {
      fired = true;
    });
    await Bun.sleep(50);
    fs.writeFileSync(path.join(tmpDir, "node_modules", "vendor.js"), "");
    await Bun.sleep(500);

    expect(fired).toBe(false);
  });

  test("creating a previously-nonexistent ignored directory does not trigger the callback", async () => {
    // Regression: an ignored dir's own creation event reports its bare name
    // with no trailing slash (e.g. "node_modules", not "node_modules/..."),
    // which a naive `startsWith("node_modules/")` check misses — this used
    // to leak one HMR event per fresh build (.build-cache didn't exist yet)
    // and caused an infinite reload loop (write generated file -> HMR
    // reload -> new request -> write again).
    let fired = false;
    watcher.watchForFileChanges(() => {
      fired = true;
    });
    await Bun.sleep(50);
    fs.mkdirSync(path.join(tmpDir, "node_modules"));
    fs.writeFileSync(path.join(tmpDir, "node_modules", "vendor.js"), "");
    await Bun.sleep(500);

    expect(fired).toBe(false);
  });

  test("changes outside ignored directories still trigger the callback", async () => {
    const eventPromise = waitForCallback((cb) => watcher.watchForFileChanges(cb));
    await Bun.sleep(50);
    fs.writeFileSync(path.join(tmpDir, "real-change.ts"), "");

    await expect(eventPromise).resolves.toBeDefined();
  });

  test("calling watchForFileChanges a second time while already watching is a no-op (first callback wins)", async () => {
    let firstFired = false;
    let secondFired = false;
    watcher.watchForFileChanges(() => {
      firstFired = true;
    });
    watcher.watchForFileChanges(() => {
      secondFired = true;
    });
    await Bun.sleep(50);
    fs.writeFileSync(path.join(tmpDir, "x.ts"), "");
    await Bun.sleep(500);

    expect(firstFired).toBe(true);
    expect(secondFired).toBe(false);
  });

  test("stopWatching allows a fresh callback to be registered afterwards", async () => {
    watcher.watchForFileChanges(() => {});
    watcher.stopWatching();

    const eventPromise = waitForCallback((cb) => watcher.watchForFileChanges(cb));
    await Bun.sleep(50);
    fs.writeFileSync(path.join(tmpDir, "y.ts"), "");

    await expect(eventPromise).resolves.toBeDefined();
  });

  test("stopWatching before ever starting is a safe no-op", () => {
    expect(() => watcher.stopWatching()).not.toThrow();
  });

  test("stopWatching twice in a row is a safe no-op", () => {
    watcher.watchForFileChanges(() => {});
    watcher.stopWatching();
    expect(() => watcher.stopWatching()).not.toThrow();
  });
});
