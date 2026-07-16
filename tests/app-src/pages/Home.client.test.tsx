import { describe, test, expect, afterEach } from "bun:test";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Home } from "../../../app-src/pages/Home";

// DOM is registered process-wide via --preload for this invocation (see
// tests/dom-preload.ts and the "test:dom" script) — no per-file
// register/unregister here, since running multiple *.client.test.tsx files
// concurrently in one process each doing their own beforeAll/afterAll
// caused a real "multiple renderers concurrently rendering the same
// context provider" warning (confirmed).
let root: Root | undefined;
let container: HTMLDivElement | undefined;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
});

describe("Home (client interaction)", () => {
  test("clicking the counter increments it", () => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root!.render(<Home />));

    const counterDiv = Array.from(container.querySelectorAll("div")).find((d) =>
      d.textContent?.startsWith("Click me"),
    ) as HTMLDivElement;
    expect(counterDiv.textContent).toBe("Click me (0)");

    act(() => counterDiv.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(counterDiv.textContent).toBe("Click me (1)");

    act(() => counterDiv.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(counterDiv.textContent).toBe("Click me (2)");
  });
});
