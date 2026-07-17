import { describe, test, expect, beforeEach } from "bun:test";
import { act } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { hydratePage, unmountCurrentPage } from "@client/mount";
import { RouteParamsProvider, useParams } from "@components/providers/RouteParamsProvider";

// DOM is registered process-wide via --preload for this invocation (see
// tests/dom-preload.ts and the "test:dom" script) — no per-file
// register/unregister, since multiple *.client.test.tsx files each doing
// their own beforeAll/afterAll while running in the same process caused a
// real "multiple renderers concurrently rendering the same context
// provider" warning (confirmed).

function Home() {
  return <span data-testid="home">home page</span>;
}
function About() {
  return <span data-testid="about">about page</span>;
}

// hydrateRoot hydrates existing markup rather than building fresh — mirror
// real usage (server sends pre-rendered HTML, client hydrates against it)
// by seeding #root with the same component's SSR output first.
function seedSsrMarkup(Page: () => React.ReactNode) {
  document.body.innerHTML = `<div id="root">${renderToStaticMarkup(<Page />)}</div>`;
}

beforeEach(() => {
  window.history.pushState(null, "", "/");
});

// Generated per-route entry files call this directly with their own page —
// no route table, no pathname lookup.
describe("hydratePage (with DOM)", () => {
  test("hydrates the given component directly", async () => {
    seedSsrMarkup(About);
    act(() => hydratePage(About));
    await Bun.sleep(20);

    expect(document.getElementById("root")?.querySelector('[data-testid="about"]')).not.toBeNull();
  });

  test("dispatches app-hydrated with the real React version after hydration", async () => {
    seedSsrMarkup(Home);
    const events: CustomEvent[] = [];
    window.addEventListener("app-hydrated", ((e: Event) => events.push(e as CustomEvent)) as EventListener);

    act(() => hydratePage(Home));
    await Bun.sleep(20);

    expect(events.length).toBe(1);
    expect(typeof events[0]!.detail.reactVersion).toBe("string");
    expect(events[0]!.detail.reactVersion.length).toBeGreaterThan(0);
  });

  test("with a route pattern, exposes the matched :id via useParams", async () => {
    function Product() {
      const { id } = useParams<{ id: string }>();
      return <span data-testid="product">{id}</span>;
    }

    window.history.pushState(null, "", "/product/42");
    // Mirrors what server.tsx actually sends: SSR markup rendered with the
    // real params in a RouteParamsProvider, not the bare component — the
    // bare component's useParams() would render empty text server-side and
    // trip a genuine hydration mismatch against the "42" hydratePage produces.
    seedSsrMarkup(() => (
      <RouteParamsProvider params={{ id: "42" }}>
        <Product />
      </RouteParamsProvider>
    ));
    act(() => hydratePage(Product, "/product/:id"));
    await Bun.sleep(20);

    expect(document.getElementById("root")?.querySelector('[data-testid="product"]')?.textContent).toBe("42");
  });

  test("the mounted root is tracked on window, not a module-private variable — so unmountCurrentPage can find it even from a separately-bundled dev script", async () => {
    // Each route's dev-mode script (src/build/routeEntries.ts's
    // buildRouteScript) is its own self-contained bundle, so a plain
    // module-scope `let currentRoot` would give every navigated-to page's
    // copy of this module its OWN, separate variable — unmountCurrentPage()
    // called from that fresh copy would never see the root actually mounted
    // by a different copy. Asserting the root lives on `window` (a real
    // global, shared across every one of those separate bundles) is what
    // pins the fix rather than just re-testing "unmount works".
    seedSsrMarkup(About);
    act(() => hydratePage(About));
    await Bun.sleep(20);

    expect((window as unknown as { __reactSsrCurrentRoot?: unknown }).__reactSsrCurrentRoot).toBeDefined();

    act(() => unmountCurrentPage());

    expect((window as unknown as { __reactSsrCurrentRoot?: unknown }).__reactSsrCurrentRoot).toBeUndefined();
    expect(document.getElementById("root")?.querySelector('[data-testid="about"]')).toBeNull();
  });
});
