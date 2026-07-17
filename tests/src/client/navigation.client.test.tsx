import { describe, test, expect, beforeEach, spyOn } from "bun:test";
import * as mountModule from "@client/mount";
import {
  isInterceptableClick,
  resolveInternalHref,
  navigate,
  initClientNavigation,
} from "@client/navigation";

// DOM is registered process-wide via --preload for this invocation (see
// tests/dom-preload.ts).

beforeEach(() => {
  window.history.pushState(null, "", "/");
  document.body.innerHTML = "";
});

describe("isInterceptableClick", () => {
  const base = { defaultPrevented: false, button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false };

  test("a plain left click is interceptable", () => {
    expect(isInterceptableClick(base)).toBe(true);
  });

  test("a middle/right click (button !== 0) is not", () => {
    expect(isInterceptableClick({ ...base, button: 1 })).toBe(false);
    expect(isInterceptableClick({ ...base, button: 2 })).toBe(false);
  });

  test("ctrl/meta/shift/alt-click (open in new tab etc.) is not", () => {
    expect(isInterceptableClick({ ...base, ctrlKey: true })).toBe(false);
    expect(isInterceptableClick({ ...base, metaKey: true })).toBe(false);
    expect(isInterceptableClick({ ...base, shiftKey: true })).toBe(false);
    expect(isInterceptableClick({ ...base, altKey: true })).toBe(false);
  });

  test("an already-handled click (defaultPrevented) is not", () => {
    expect(isInterceptableClick({ ...base, defaultPrevented: true })).toBe(false);
  });
});

describe("resolveInternalHref", () => {
  test("null when there's no link at all", () => {
    expect(resolveInternalHref(null, "http://localhost")).toBeNull();
  });

  test("returns pathname + search for a same-origin link", () => {
    const link = document.createElement("a");
    link.href = "http://localhost/about?tab=1";
    expect(resolveInternalHref(link, "http://localhost")).toBe("/about?tab=1");
  });

  test("null for a cross-origin link", () => {
    const link = document.createElement("a");
    link.href = "http://example.com/about";
    expect(resolveInternalHref(link, "http://localhost")).toBeNull();
  });
});

describe("navigate", () => {
  function fakeDeps(html: string, importModule = async (_specifier: string) => undefined) {
    return {
      fetchImpl: async () => new Response(html, { status: 200 }),
      importModule,
    };
  }

  test("swaps #root's content with the fetched page's #root, and imports its script", async () => {
    document.body.innerHTML = '<div id="root">old content</div>';
    const html =
      '<html><head><title>About</title></head><body>' +
      '<div id="root">new content</div>' +
      '<script type="module" src="/static/about.abc123.js"></script>' +
      "</body></html>";

    const importCalls: string[] = [];
    await navigate("/about", fakeDeps(html, async (specifier) => void importCalls.push(specifier)));

    expect(document.getElementById("root")?.innerHTML).toBe("new content");
    expect(importCalls).toEqual(["http://localhost/static/about.abc123.js"]);
  });

  test("unmounts the outgoing page before swapping the DOM", async () => {
    document.body.innerHTML = '<div id="root">old</div>';
    const unmountSpy = spyOn(mountModule, "unmountCurrentPage");

    const html = '<div id="root">new</div><script type="module" src="/static/x.js"></script>';
    await navigate("/x", fakeDeps(html));

    expect(unmountSpy).toHaveBeenCalledTimes(1);
    unmountSpy.mockRestore();
  });

  test("falls back to a real navigation when the response isn't ok", async () => {
    document.body.innerHTML = '<div id="root">old</div>';
    let assignedTo: string | undefined;
    const deps = {
      fetchImpl: async () => new Response("not found", { status: 404 }),
      importModule: async () => undefined,
    };

    // happy-dom's window.location.href setter actually attempts navigation
    // in some environments — spy on the setter itself rather than asserting
    // real navigation happened.
    const originalHref = Object.getOwnPropertyDescriptor(window.location, "href");
    Object.defineProperty(window.location, "href", {
      configurable: true,
      set: (value: string) => {
        assignedTo = value;
      },
      get: () => "http://localhost/",
    });

    await navigate("/missing", deps);
    expect(assignedTo).toBe("/missing");

    if (originalHref) Object.defineProperty(window.location, "href", originalHref);
  });

  test("falls back to a real navigation when the fetched page has no #root or script", async () => {
    let assignedTo: string | undefined;
    const originalHref = Object.getOwnPropertyDescriptor(window.location, "href");
    Object.defineProperty(window.location, "href", {
      configurable: true,
      set: (value: string) => {
        assignedTo = value;
      },
      get: () => "http://localhost/",
    });

    document.body.innerHTML = '<div id="root">old</div>';
    await navigate("/weird", fakeDeps("<html><body>no root, no script here</body></html>"));
    expect(assignedTo).toBe("/weird");

    if (originalHref) Object.defineProperty(window.location, "href", originalHref);
  });
});

describe("initClientNavigation", () => {
  test("intercepts a click on a data-client-link anchor: prevents default and pushes history state", () => {
    document.body.innerHTML = '<a href="/about" data-client-link="true">About</a><div id="root"></div>';
    // Real navigate() would run after pushState — stub fetch so it resolves
    // to a harmless non-ok response instead of hitting the network.
    const fetchSpy = spyOn(globalThis, "fetch").mockResolvedValue(new Response("", { status: 404 }));
    const originalHref = Object.getOwnPropertyDescriptor(window.location, "href");
    Object.defineProperty(window.location, "href", {
      configurable: true,
      set: () => undefined,
      get: () => "http://localhost/",
    });

    initClientNavigation();

    const link = document.querySelector("a")!;
    const event = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
    link.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(window.location.pathname).toBe("/about");

    fetchSpy.mockRestore();
    if (originalHref) Object.defineProperty(window.location, "href", originalHref);
  });

  test("does not intercept a click on a plain anchor without data-client-link", () => {
    document.body.innerHTML = '<a href="/about">About</a>';
    const link = document.querySelector("a")!;
    const event = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
    link.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
  });
});
