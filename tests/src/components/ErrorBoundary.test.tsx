import { describe, test, expect } from "bun:test";
import { renderToStaticMarkup, renderToReadableStream } from "react-dom/server";
import { ErrorBoundary } from "@components/ErrorBoundary";

function Boom(): never {
  throw new Error("boom");
}

describe("ErrorBoundary (no error — sanity check on both SSR renderers)", () => {
  test("renders children normally under renderToStaticMarkup", () => {
    const html = renderToStaticMarkup(
      <ErrorBoundary fallback={<span>fallback</span>}>
        <span>ok content</span>
      </ErrorBoundary>,
    );
    expect(html).toContain("ok content");
    expect(html).not.toContain("fallback");
  });

  test("renders children normally under renderToReadableStream", async () => {
    const stream = await renderToReadableStream(
      <ErrorBoundary fallback={<span>fallback</span>}>
        <span>ok content</span>
      </ErrorBoundary>,
    );
    const html = await new Response(stream).text();
    expect(html).toContain("ok content");
    expect(html).not.toContain("fallback");
  });
});

// IMPORTANT, confirmed directly (see /tmp repro during development, not
// checked in): under Bun, react-dom/server resolves to react-dom's "bun"
// export condition (react-dom-server.bun.development.js), and that build
// does NOT run getDerivedStateFromError/componentDidCatch during SSR — a
// throwing descendant still rejects/throws the whole render, React error
// boundary present or not. This is a real, current gap in Bun's react-dom
// build, not a framework bug: the standard Node/edge-light react-dom/server
// builds *do* support this. Two consequences: (1) ErrorBoundary here is
// genuinely only a client-side safety net until Bun's build catches up —
// documented on the component itself; (2) server.tsx's own render calls
// still need their own top-level try/catch → 500 fallback (see
// src/server.tsx), since ErrorBoundary cannot be relied on to prevent an
// unhandled render-time throw from reaching there.
describe("ErrorBoundary (SSR error recovery — currently NOT supported under Bun's react-dom/server build)", () => {
  test("a throwing child still rejects renderToReadableStream, even wrapped in a boundary", async () => {
    await expect(
      renderToReadableStream(
        <ErrorBoundary fallback={<span>fallback</span>}>
          <Boom />
        </ErrorBoundary>,
      ),
    ).rejects.toThrow("boom");
  });

  test("a throwing child still throws under renderToStaticMarkup, even wrapped in a boundary", () => {
    expect(() =>
      renderToStaticMarkup(
        <ErrorBoundary fallback={<span>fallback</span>}>
          <Boom />
        </ErrorBoundary>,
      ),
    ).toThrow("boom");
  });
});
