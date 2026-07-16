import { describe, test, expect, afterEach } from "bun:test";
import fs from "fs";
import os from "os";
import path from "path";
import { loadConfig } from "@utils/config-loader";

const tmpFiles: string[] = [];

function tmpConfigPath(): string {
  const p = path.join(os.tmpdir(), `app.config.test-${Date.now()}-${Math.random().toString(36).slice(2)}.ts`);
  tmpFiles.push(p);
  return p;
}

afterEach(() => {
  while (tmpFiles.length) {
    const p = tmpFiles.pop()!;
    if (fs.existsSync(p)) fs.unlinkSync(p);
  }
});

describe("loadConfig", () => {
  test("missing config file falls back to defaults", async () => {
    const missingPath = tmpConfigPath(); // never written
    const config = await loadConfig(missingPath);

    expect(config.main).toBe("./src/app.tsx");
    expect(config.build.outDir).toBe("./dist");
    expect(config.build.minify).toBe(true);
    expect(config.dev.server.port).toBe(3000);
    expect(config.scss.exclude).toEqual(["node_modules"]);
  });

  test("valid partial user config overrides only the specified fields", async () => {
    const p = tmpConfigPath();
    fs.writeFileSync(
      p,
      `export default { build: { outDir: "./custom-dist" }, dev: { server: { port: 9999 } } };`,
    );
    const config = await loadConfig(p);

    expect(config.build.outDir).toBe("./custom-dist");
    // untouched sibling fields keep their defaults
    expect(config.build.assetsDir).toBe("./public");
    expect(config.build.minify).toBe(true);
    expect(config.dev.server.port).toBe(9999);
    expect(config.dev.server.host).toBe("localhost");
  });

  test("array fields are replaced wholesale, not merged element-wise", async () => {
    const p = tmpConfigPath();
    fs.writeFileSync(p, `export default { scss: { include: ["custom"] } };`);
    const config = await loadConfig(p);

    expect(config.scss.include).toEqual(["custom"]);
    expect(config.scss.exclude).toEqual(["node_modules"]); // default, untouched
  });

  test("module with no default export falls back to defaults", async () => {
    const p = tmpConfigPath();
    fs.writeFileSync(p, `export const somethingElse = 42;`);
    const config = await loadConfig(p);

    expect(config.build.outDir).toBe("./dist");
  });

  test("wrong type for an existing field throws a clear, actionable error", async () => {
    const p = tmpConfigPath();
    fs.writeFileSync(p, `export default { build: { minify: 123 } };`);

    await expect(loadConfig(p)).rejects.toThrow(/build\.minify/);
  });

  test("wrong type error message names the invalid path and expected type", async () => {
    const p = tmpConfigPath();
    fs.writeFileSync(p, `export default { dev: { server: { port: "not-a-number" } } };`);

    await expect(loadConfig(p)).rejects.toThrow(/dev\.server\.port/);
  });

  test("default export that isn't an object (e.g. a string) is rejected", async () => {
    const p = tmpConfigPath();
    fs.writeFileSync(p, `export default "oops";`);

    await expect(loadConfig(p)).rejects.toThrow();
  });

  test("default export that is an array is rejected", async () => {
    const p = tmpConfigPath();
    fs.writeFileSync(p, `export default [1, 2, 3];`);

    await expect(loadConfig(p)).rejects.toThrow();
  });

  test("a genuine syntax error in the config file propagates as an error (not swallowed as missing)", async () => {
    const p = tmpConfigPath();
    fs.writeFileSync(p, `this is not valid typescript @#$(`);

    await expect(loadConfig(p)).rejects.toThrow();
  });

  test("unknown extra fields in user config are ignored, not rejected", async () => {
    const p = tmpConfigPath();
    fs.writeFileSync(p, `export default { build: { outDir: "./x" }, notARealField: true };`);

    const config = await loadConfig(p);
    expect(config.build.outDir).toBe("./x");
    expect((config as any).notARealField).toBeUndefined();
  });

  test("real app.config.ts in this repo loads and validates successfully", async () => {
    // Integration check against the actual project config, using the
    // default (no-arg) call path — exercises the real CONFIG_PATH resolution.
    const config = await loadConfig();
    expect(config.main).toBe("./app-src/app.tsx");
    expect(config.build.assetsDir).toBe("./app-src/assets");
  });
});
