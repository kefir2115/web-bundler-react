import { describe, test, expect, afterEach, spyOn } from "bun:test";
import fs from "fs";
import os from "os";
import path from "path";
import { buildClient } from "@client/clientUtils";

const tmpFiles: string[] = [];

function tmpEntry(content: string): string {
  const p = path.join(os.tmpdir(), `client-utils-test-${Date.now()}-${Math.random().toString(36).slice(2)}.tsx`);
  fs.writeFileSync(p, content);
  tmpFiles.push(p);
  return p;
}

afterEach(() => {
  while (tmpFiles.length) {
    const p = tmpFiles.pop()!;
    if (fs.existsSync(p)) fs.unlinkSync(p);
  }
});

describe("buildClient", () => {
  test("builds the real project entry (app-src/app.tsx) successfully", async () => {
    const [artifact] = await buildClient();
    const output = await artifact!.text();
    expect(output.length).toBeGreaterThan(0);
  });

  test("builds a valid custom entrypoint and includes its content", async () => {
    const entry = tmpEntry(`console.log("marker-value-12345");`);
    const [artifact] = await buildClient([entry]);
    expect(await artifact!.text()).toContain("marker-value-12345");
  });

  test("a broken entrypoint throws, not a silent empty string", async () => {
    // Bun.build() defaults to `throw: true` (Bun 1.2+) — a syntax error
    // throws natively (AggregateError) before ever populating
    // results.success, so buildClient's own `if (!results.success)` wrap
    // never actually fires for this class of error under current Bun
    // defaults. Still correct either way: this asserts errors genuinely
    // propagate, not the specific wrapped message.
    const entry = tmpEntry(`this is not valid syntax @#$(`);
    await expect(buildClient([entry])).rejects.toThrow();
  });

  test("an entrypoint that imports and uses a nonexistent module throws", async () => {
    // Must actually use the import — an unused named import can get
    // dead-code-eliminated before Bun ever attempts to resolve it,
    // silently succeeding instead of failing (confirmed).
    const entry = tmpEntry(`import { x } from "./does-not-exist-anywhere";\nconsole.log(x);`);
    await expect(buildClient([entry])).rejects.toThrow();
  });

  test("results.success === false is handled with the wrapped error message (mocked — real Bun.build defaults to throwing instead, see above)", async () => {
    const buildSpy = spyOn(Bun, "build").mockResolvedValue({
      success: false,
      logs: [{ message: "mocked failure reason" } as any],
      outputs: [],
    } as any);

    await expect(buildClient(["/irrelevant/path.tsx"])).rejects.toThrow(
      /Failed to build client:\nmocked failure reason/,
    );

    buildSpy.mockRestore();
  });
});
