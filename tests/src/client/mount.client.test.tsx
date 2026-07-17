import { describe, test, expect, beforeEach } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { mountRouter, hydratePage } from "@client/mount";
import { Router, Route } from "@components/Router";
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

function router() {
  return (
    <Router>
      <Route path="/" component={Home} />
      <Route path="/about" component={About} />
    </Router>
  );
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

describe("mountRouter (with DOM)", () => {
  test("hydrates the component matching the current pathname", async () => {
    window.history.pushState(null, "", "/about");
    seedSsrMarkup(About);
    mountRouter(router());
    await Bun.sleep(20); // let hydrateRoot's microtask flush

    expect(document.getElementById("root")?.querySelector('[data-testid="about"]')).not.toBeNull();
  });

  test("hydrates '/' correctly", async () => {
    window.history.pushState(null, "", "/");
    seedSsrMarkup(Home);
    mountRouter(router());
    await Bun.sleep(20);

    expect(document.getElementById("root")?.querySelector('[data-testid="home"]')).not.toBeNull();
  });

  test("no matching route for the current pathname: does not throw, leaves #root untouched", async () => {
    window.history.pushState(null, "", "/does-not-exist");
    document.body.innerHTML = '<div id="root"></div>';
    expect(() => mountRouter(router())).not.toThrow();
    await Bun.sleep(20);

    expect(document.getElementById("root")?.innerHTML).toBe("");
  });

  test("dispatches app-hydrated with the real React version after hydration", async () => {
    window.history.pushState(null, "", "/");
    seedSsrMarkup(Home);
    const events: CustomEvent[] = [];
    window.addEventListener("app-hydrated", ((e: Event) => events.push(e as CustomEvent)) as EventListener);

    mountRouter(router());
    await Bun.sleep(20);

    expect(events.length).toBe(1);
    expect(typeof events[0]!.detail.reactVersion).toBe("string");
    expect(events[0]!.detail.reactVersion.length).toBeGreaterThan(0);
  });
});

// Generated per-route entry files call this directly with their own page —
// no route table, no pathname lookup.
describe("hydratePage (with DOM)", () => {
  test("hydrates the given component directly", async () => {
    seedSsrMarkup(About);
    hydratePage(About);
    await Bun.sleep(20);

    expect(document.getElementById("root")?.querySelector('[data-testid="about"]')).not.toBeNull();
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
    hydratePage(Product, "/product/:id");
    await Bun.sleep(20);

    expect(document.getElementById("root")?.querySelector('[data-testid="product"]')?.textContent).toBe("42");
  });
});

describe("mountRouter with dynamic routes (with DOM)", () => {
  function Product() {
    const { id } = useParams<{ id: string }>();
    return <span data-testid="product">{id}</span>;
  }

  function dynamicRouter() {
    return (
      <Router>
        <Route path="/" component={Home} />
        <Route path="/product/:id" component={Product} />
      </Router>
    );
  }

  test("matches a dynamic route and exposes its param via useParams", async () => {
    window.history.pushState(null, "", "/product/7");
    seedSsrMarkup(() => (
      <RouteParamsProvider params={{ id: "7" }}>
        <Product />
      </RouteParamsProvider>
    ));
    mountRouter(dynamicRouter());
    await Bun.sleep(20);

    expect(document.getElementById("root")?.querySelector('[data-testid="product"]')?.textContent).toBe("7");
  });
});
