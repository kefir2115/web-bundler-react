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
    // Not an exact-URL match — see the cache-busting test below for why a
    // query param is deliberately appended.
    expect(importCalls).toHaveLength(1);
    expect(importCalls[0]).toMatch(/^http:\/\/localhost\/static\/about\.abc123\.js\?/);
  });

  test("busts the browser's module cache by appending a unique query param on every navigate() call, even to the same URL", async () => {
    // Content-hashed script URLs are stable per build, so revisiting a route
    // already visited once this session resolves to the exact same
    // import() specifier — which the browser's module cache would
    // short-circuit without re-running the module's top-level code (i.e.
    // hydratePage()/initClientNavigation() never fire again). Confirmed
    // live in a real browser: navigating Home -> About -> Home left Home's
    // freshly swapped-in markup completely un-hydrated the second time, so
    // its own click handlers (e.g. a page-level counter) silently did
    // nothing. This pins that every navigate() call, even to an identical
    // path, produces a distinct import specifier.
    document.body.innerHTML = '<div id="root">old</div>';
    const html = '<div id="root">new</div><script type="module" src="/static/same.js"></script>';

    const importCalls: string[] = [];
    const importModule = async (specifier: string) => void importCalls.push(specifier);
    await navigate("/same", fakeDeps(html, importModule));
    await navigate("/same", fakeDeps(html, importModule));

    expect(importCalls).toHaveLength(2);
    expect(importCalls[0]).not.toBe(importCalls[1]);
    expect(importCalls[0]).toMatch(/^http:\/\/localhost\/static\/same\.js\?/);
    expect(importCalls[1]).toMatch(/^http:\/\/localhost\/static\/same\.js\?/);
  });

  test("unmounts the outgoing page before swapping the DOM", async () => {
    document.body.innerHTML = '<div id="root">old</div>';
    const unmountSpy = spyOn(mountModule, "unmountCurrentPage");

    const html = '<div id="root">new</div><script type="module" src="/static/x.js"></script>';
    await navigate("/x", fakeDeps(html));

    expect(unmountSpy).toHaveBeenCalledTimes(1);
    unmountSpy.mockRestore();
  });

  test("an older in-flight navigate() call is superseded by a newer one, and never applies its own DOM mutation", async () => {
    // Regression for the concurrency bug the __reactSsrNavToken guard fixes:
    // with duplicate click listeners (the other bug fixed this session),
    // one real click used to fire navigate() multiple times concurrently,
    // and whichever fetch happened to resolve last would win regardless of
    // which was actually the most recent click — racing DOM mutations
    // against each other and crashing React's cleanup on the way out.
    document.body.innerHTML = '<div id="root">old</div>';
    let resolveFirstFetch!: (res: Response) => void;
    const firstFetch = new Promise<Response>((resolve) => {
      resolveFirstFetch = resolve;
    });
    const firstDeps = { fetchImpl: async () => firstFetch, importModule: async () => undefined };
    const secondHtml = '<div id="root">second</div><script type="module" src="/static/second.js"></script>';

    const firstNavigate = navigate("/first", firstDeps);
    const secondNavigate = navigate("/second", fakeDeps(secondHtml));
    await secondNavigate;

    expect(document.getElementById("root")?.innerHTML).toBe("second");

    // The first call's fetch only resolves now, well after the second
    // navigation already completed — it must not clobber "second" on its
    // way through.
    const firstHtml = '<div id="root">first</div><script type="module" src="/static/first.js"></script>';
    resolveFirstFetch(new Response(firstHtml, { status: 200 }));
    await firstNavigate;

    expect(document.getElementById("root")?.innerHTML).toBe("second");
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

  test("calling initClientNavigation again (simulating a second per-route bundle re-running its own top-level call) does not attach a second listener", () => {
    // Each route's dev-mode script is its own self-contained bundle, so a
    // plain module-scope `let installed` would reset to false in every
    // freshly-imported page's copy of this module — every client-side
    // navigation would then stack a duplicate click/popstate listener on
    // top of the last (confirmed live: after a few navigations, one real
    // click fired the handler N times concurrently, racing multiple
    // navigate() calls against the same #root). Resetting the window flag
    // here simulates that "fresh bundle" state to pin the guard actually
    // works, rather than only ever observing the already-installed case.
    (window as unknown as { __reactSsrNavInstalled?: boolean }).__reactSsrNavInstalled = false;
    const addEventListenerSpy = spyOn(document, "addEventListener");

    initClientNavigation();
    initClientNavigation();

    const clickCalls = addEventListenerSpy.mock.calls.filter(([type]) => type === "click");
    expect(clickCalls.length).toBe(1);
    addEventListenerSpy.mockRestore();
  });
});
