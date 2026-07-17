import { describe, test, expect, afterEach } from "bun:test";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ErrorBoundary } from "@components/ErrorBoundary";

// DOM registered process-wide via --preload (see tests/dom-preload.ts) — see
// Home.client.test.tsx for why this doesn't register/unregister per file.
let root: Root | undefined;
let container: HTMLDivElement | undefined;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
});

function Boom(): never {
  throw new Error("boom");
}

describe("ErrorBoundary (client render — this is where it actually recovers; see the SSR test file for why not there)", () => {
  test("catches a render-time throw and shows the fallback instead of crashing the tree", () => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);

    act(() =>
      root!.render(
        <ErrorBoundary fallback={<span>fallback</span>}>
          <Boom />
        </ErrorBoundary>,
      ),
    );

    expect(container.textContent).toBe("fallback");
  });

  test("a function fallback receives the real error", () => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);

    act(() =>
      root!.render(
        <ErrorBoundary fallback={(error) => <span>{`caught: ${error.message}`}</span>}>
          <Boom />
        </ErrorBoundary>,
      ),
    );

    expect(container.textContent).toBe("caught: boom");
  });

  test("onError fires with the caught error", () => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    let caught: Error | null = null;

    act(() =>
      root!.render(
        <ErrorBoundary fallback={<span>fallback</span>} onError={(error) => (caught = error)}>
          <Boom />
        </ErrorBoundary>,
      ),
    );

    expect(caught).not.toBeNull();
    expect((caught as unknown as Error).message).toBe("boom");
  });

  test("renders children normally, no fallback, when nothing throws", () => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);

    act(() =>
      root!.render(
        <ErrorBoundary fallback={<span>fallback</span>}>
          <span>ok content</span>
        </ErrorBoundary>,
      ),
    );

    expect(container.textContent).toBe("ok content");
  });
});
