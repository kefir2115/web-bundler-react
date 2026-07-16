import { describe, test, expect } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import {
  ElementProvider,
  ElementPlace,
  Portal,
  renderHeadForSSR,
} from "@components/providers/ElementProvider";

// No DOM registered in this file — typeof document === "undefined" holds,
// exercising the genuine server-render code paths. (--isolate keeps this
// separate from ElementProvider.client.test.tsx's happy-dom registration.)

describe("renderHeadForSSR (server-only)", () => {
  // renderHeadForSSR wraps its argument in its own internal ElementProvider,
  // so the page passed in must NOT already be wrapped in one — an outer
  // ElementProvider here would shadow the internal one (nearest-context-
  // wins), and setHeadContent would never reach it.

  test("collects a single element and marks it with data-ssr-head", () => {
    const page = (
      <Portal name="head">
        <title>Hello</title>
      </Portal>
    );
    const head = renderHeadForSSR(page);
    const html = renderToStaticMarkup(<>{head}</>);
    expect(html).toBe('<title data-ssr-head="true">Hello</title>');
  });

  test("collects multiple sibling elements, each individually marked", () => {
    const page = (
      <Portal name="head">
        <title>Hello</title>
        <meta name="description" content="desc" />
      </Portal>
    );
    const html = renderToStaticMarkup(<>{renderHeadForSSR(page)}</>);
    expect(html).toBe(
      '<title data-ssr-head="true">Hello</title><meta name="description" content="desc" data-ssr-head="true"/>',
    );
  });

  test("no head content at all returns nothing to render", () => {
    const page = <div>just a body</div>;
    const html = renderToStaticMarkup(<>{renderHeadForSSR(page) ?? null}</>);
    expect(html).toBe("");
  });

  test("plain text children pass through without a marker (only elements get one)", () => {
    const page = <Portal name="head">just text, no element</Portal>;
    const html = renderToStaticMarkup(<>{renderHeadForSSR(page)}</>);
    expect(html).toBe("just text, no element");
  });

  test("mixed text and element children: only the element is marked", () => {
    // Uses <meta>, not <title> — React 19 hoists <title>/<meta>/<link> out
    // of normal document order as part of its built-in Document Metadata
    // support, which would make this a test of React's hoisting instead of
    // Children.map's order-preservation (confirmed: the raw JSX children
    // array and Children.map's output both stay in source order; only
    // renderToStaticMarkup's final placement of <title> moves).
    const page = (
      <Portal name="head">
        before-text
        <span data-x="y" />
      </Portal>
    );
    const html = renderToStaticMarkup(<>{renderHeadForSSR(page)}</>);
    expect(html).toBe('before-text<span data-x="y" data-ssr-head="true"></span>');
  });

  test("content outside <Portal name=\"head\"> is not collected as head content", () => {
    const page = (
      <div>
        <title>should not leak into head</title>
      </div>
    );
    const html = renderToStaticMarkup(<>{renderHeadForSSR(page) ?? null}</>);
    expect(html).toBe("");
  });
});

describe("Portal (server-only, non-head names)", () => {
  test("a non-head Portal with no matching target renders nothing on the server", () => {
    const html = renderToStaticMarkup(
      <ElementProvider>
        <Portal name="sidebar">sidebar content</Portal>
      </ElementProvider>,
    );
    expect(html).toBe("");
  });

  test("Portal for name=\"head\" on the server does not render inline, even without a provider consuming it via renderHeadForSSR", () => {
    const html = renderToStaticMarkup(
      <ElementProvider>
        <Portal name="head">
          <title>invisible here</title>
        </Portal>
      </ElementProvider>,
    );
    expect(html).toBe("");
  });
});

describe("ElementPlace (server-only)", () => {
  test("a reserved name (\"head\") never renders a marker div", () => {
    const html = renderToStaticMarkup(
      <ElementProvider>
        <ElementPlace name="head" />
      </ElementProvider>,
    );
    expect(html).toBe("");
  });

  test("a non-reserved name renders its marker div with the expected id", () => {
    const html = renderToStaticMarkup(
      <ElementProvider>
        <ElementPlace name="sidebar" />
      </ElementProvider>,
    );
    expect(html).toBe('<div id="element-place-sidebar"></div>');
  });
});
