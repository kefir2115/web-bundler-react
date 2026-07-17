import { describe, test, expect, spyOn } from "bun:test";
import {
  Router,
  Route,
  collectRoutes,
  matchPath,
  matchRoute,
  isDynamicRoute,
  routeTier,
  toHonoPattern,
  validateRoutePattern,
} from "@components/Router";

function Home() {
  return null;
}
function About() {
  return null;
}

describe("Router / Route", () => {
  test("Router renders null", () => {
    expect(Router({ children: null })).toBeNull();
  });

  test("Route renders null", () => {
    expect(Route({ path: "/", component: Home })).toBeNull();
  });
});

describe("collectRoutes", () => {
  test("collects multiple Route children into a path -> component map", () => {
    const router = (
      <Router>
        <Route path="/" component={Home} />
        <Route path="/about" component={About} />
      </Router>
    );
    expect(collectRoutes(router).routes).toEqual({ "/": Home, "/about": About });
  });

  test("collects a single Route child (not wrapped in an array)", () => {
    const router = <Router><Route path="/" component={Home} /></Router>;
    expect(collectRoutes(router).routes).toEqual({ "/": Home });
  });

  test("ignores non-Route children", () => {
    const router = (
      <Router>
        <div>not a route</div>
        <Route path="/" component={Home} />
        {"a stray text child"}
        {null}
        {undefined}
        {false}
      </Router>
    );
    expect(collectRoutes(router).routes).toEqual({ "/": Home });
  });

  test("empty Router (no children) collects no routes", () => {
    const router = <Router>{null}</Router>;
    expect(collectRoutes(router).routes).toEqual({});
  });

  test("Router with undefined children collects no routes", () => {
    const router = <Router />;
    expect(collectRoutes(router).routes).toEqual({});
  });

  test("duplicate paths: the last Route wins", () => {
    function Old() {
      return null;
    }
    const router = (
      <Router>
        <Route path="/" component={Old} />
        <Route path="/" component={Home} />
      </Router>
    );
    expect(collectRoutes(router).routes).toEqual({ "/": Home });
  });

  test("a component that happens to render null elsewhere is not mistaken for a Route", () => {
    function DecoyThatReturnsNull() {
      return null;
    }
    const router = (
      <Router>
        <DecoyThatReturnsNull />
        <Route path="/" component={Home} />
      </Router>
    );
    expect(collectRoutes(router).routes).toEqual({ "/": Home });
  });

  test("no notFoundPath when no Route is marked notFound", () => {
    const router = (
      <Router>
        <Route path="/" component={Home} />
      </Router>
    );
    expect(collectRoutes(router).notFoundPath).toBeUndefined();
  });

  test("notFoundPath is set from the Route marked notFound", () => {
    function NotFound() {
      return null;
    }
    const router = (
      <Router>
        <Route path="/" component={Home} />
        <Route path="/404" component={NotFound} notFound />
      </Router>
    );
    expect(collectRoutes(router).notFoundPath).toBe("/404");
  });

  test("a dynamic route marked notFound throws", () => {
    function NotFound() {
      return null;
    }
    const router = (
      <Router>
        <Route path="/errors/:code" component={NotFound} notFound />
      </Router>
    );
    expect(() => collectRoutes(router)).toThrow(/has to be static/);
  });

  test("two different routes both marked notFound throws", () => {
    function NotFoundA() {
      return null;
    }
    function NotFoundB() {
      return null;
    }
    const router = (
      <Router>
        <Route path="/404" component={NotFoundA} notFound />
        <Route path="/oops" component={NotFoundB} notFound />
      </Router>
    );
    expect(() => collectRoutes(router)).toThrow(/Multiple routes marked notFound/);
  });

  test("declaring a route with a required segment after an optional one throws at collection time", () => {
    function Bad() {
      return null;
    }
    const router = (
      <Router>
        <Route path="/a/:b?/c" component={Bad} />
      </Router>
    );
    expect(() => collectRoutes(router)).toThrow(/optional segments must be trailing/);
  });
});

describe("matchPath", () => {
  test("exact static match has no params", () => {
    expect(matchPath("/about", "/about")).toEqual({});
  });

  test("static mismatch returns null", () => {
    expect(matchPath("/about", "/home")).toBeNull();
  });

  test("single dynamic segment binds a param", () => {
    expect(matchPath("/product/:id", "/product/42")).toEqual({ id: "42" });
  });

  test("multiple dynamic segments bind multiple params", () => {
    expect(matchPath("/users/:userId/posts/:postId", "/users/7/posts/99")).toEqual({
      userId: "7",
      postId: "99",
    });
  });

  test("mismatched segment count returns null", () => {
    expect(matchPath("/product/:id", "/product/42/reviews")).toBeNull();
  });

  test("decodes URI-encoded param values", () => {
    expect(matchPath("/search/:term", "/search/hello%20world")).toEqual({ term: "hello world" });
  });

  test("root pattern only matches root path", () => {
    expect(matchPath("/", "/")).toEqual({});
    expect(matchPath("/", "/about")).toBeNull();
  });

  test("catch-all segment binds every remaining segment joined with /", () => {
    expect(matchPath("/docs/*rest", "/docs/a/b/c")).toEqual({ rest: "a/b/c" });
  });

  test("catch-all binds a single trailing segment too", () => {
    expect(matchPath("/docs/*rest", "/docs/intro")).toEqual({ rest: "intro" });
  });

  test("catch-all requires at least one segment of its own", () => {
    expect(matchPath("/docs/*rest", "/docs")).toBeNull();
  });

  test("catch-all combines with a fixed dynamic segment ahead of it", () => {
    expect(matchPath("/:section/*rest", "/docs/a/b")).toEqual({ section: "docs", rest: "a/b" });
  });

  test("catch-all decodes each segment before joining", () => {
    expect(matchPath("/docs/*rest", "/docs/hello%20world/b")).toEqual({ rest: "hello world/b" });
  });

  test("a catch-all not in the last position throws", () => {
    expect(() => matchPath("/docs/*rest/edit", "/docs/a/edit")).toThrow(/must be the last segment/);
  });

  test("optional segment binds when present", () => {
    expect(matchPath("/posts/:year/:month?", "/posts/2024/06")).toEqual({ year: "2024", month: "06" });
  });

  test("optional segment is entirely absent from params when not in the URL", () => {
    const params = matchPath("/posts/:year/:month?", "/posts/2024");
    expect(params).toEqual({ year: "2024" });
    expect(params).not.toHaveProperty("month");
  });

  test("multiple trailing optional segments fill left to right", () => {
    expect(matchPath("/posts/:year/:month?/:day?", "/posts/2024")).toEqual({ year: "2024" });
    expect(matchPath("/posts/:year/:month?/:day?", "/posts/2024/06")).toEqual({ year: "2024", month: "06" });
    expect(matchPath("/posts/:year/:month?/:day?", "/posts/2024/06/15")).toEqual({
      year: "2024",
      month: "06",
      day: "15",
    });
  });

  test("optional segment does not match one extra unbound segment", () => {
    expect(matchPath("/posts/:year/:month?", "/posts/2024/06/15")).toBeNull();
  });

  test("optional segment combined with a trailing catch-all", () => {
    expect(matchPath("/a/:b?/*rest", "/a/x/y/z")).toEqual({ b: "x", rest: "y/z" });
    expect(matchPath("/a/:b?/*rest", "/a/y/z")).toEqual({ b: "y", rest: "z" });
  });

  test("a required segment after an optional one throws", () => {
    expect(() => matchPath("/a/:b?/c", "/a/x/c")).toThrow(/optional segments must be trailing/);
  });

  test("a literal segment after an optional one throws", () => {
    expect(() => matchPath("/a/:b?/edit", "/a/edit")).toThrow(/optional segments must be trailing/);
  });
});

describe("validateRoutePattern", () => {
  test("does not throw for ordinary static/dynamic/optional/catch-all patterns", () => {
    expect(() => validateRoutePattern("/about")).not.toThrow();
    expect(() => validateRoutePattern("/product/:id")).not.toThrow();
    expect(() => validateRoutePattern("/posts/:year/:month?/:day?")).not.toThrow();
    expect(() => validateRoutePattern("/docs/*rest")).not.toThrow();
    expect(() => validateRoutePattern("/a/:b?/*rest")).not.toThrow();
  });

  test("throws for a catch-all not in the last position", () => {
    expect(() => validateRoutePattern("/docs/*rest/edit")).toThrow(/must be the last segment/);
  });

  test("throws for a required segment after an optional one", () => {
    expect(() => validateRoutePattern("/a/:b?/:c")).toThrow(/optional segments must be trailing/);
  });
});

describe("isDynamicRoute", () => {
  test("static routes are not dynamic", () => {
    expect(isDynamicRoute("/about")).toBe(false);
    expect(isDynamicRoute("/")).toBe(false);
  });

  test("routes with a :param segment are dynamic", () => {
    expect(isDynamicRoute("/product/:id")).toBe(true);
  });

  test("routes with a *catch-all segment are dynamic", () => {
    expect(isDynamicRoute("/docs/*rest")).toBe(true);
  });
});

describe("toHonoPattern", () => {
  test("leaves static routes untouched", () => {
    expect(toHonoPattern("/about")).toBe("/about");
  });

  test("leaves :param routes untouched (Hono already understands these)", () => {
    expect(toHonoPattern("/product/:id")).toBe("/product/:id");
  });

  test("translates *name into Hono's named greedy regex capture", () => {
    expect(toHonoPattern("/docs/*rest")).toBe("/docs/:rest{.+}");
  });
});

describe("matchRoute", () => {
  function Product() {
    return null;
  }

  test("finds the matching route and returns its component + params", () => {
    const routes = { "/": Home, "/about": About, "/product/:id": Product };
    expect(matchRoute(routes, "/product/42")).toEqual({ component: Product, params: { id: "42" } });
  });

  test("returns null when no route matches", () => {
    const routes = { "/": Home, "/about": About };
    expect(matchRoute(routes, "/does-not-exist")).toBeNull();
  });

  test("static routes still resolve with empty params", () => {
    const routes = { "/": Home, "/about": About };
    expect(matchRoute(routes, "/about")).toEqual({ component: About, params: {} });
  });

  test("a static route wins over a same-shaped dynamic route regardless of declaration order", () => {
    function Static() {
      return null;
    }
    const dynamicFirst = { "/product/:id": Product, "/product/new": Static };
    const staticFirst = { "/product/new": Static, "/product/:id": Product };

    expect(matchRoute(dynamicFirst, "/product/new")).toEqual({ component: Static, params: {} });
    expect(matchRoute(staticFirst, "/product/new")).toEqual({ component: Static, params: {} });
  });

  test("warns when a path matches both a static and a dynamic route", () => {
    const warnSpy = spyOn(console, "warn").mockImplementation(() => undefined);
    const routes = { "/product/:id": Product, "/product/new": Home };

    matchRoute(routes, "/product/new");

    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0]![0]).toContain("/product/new");
    expect(warnSpy.mock.calls[0]![0]).toContain("/product/:id");
    warnSpy.mockRestore();
  });

  test("does not warn when only one route matches", () => {
    const warnSpy = spyOn(console, "warn").mockImplementation(() => undefined);
    const routes = { "/": Home, "/about": About, "/product/:id": Product };

    matchRoute(routes, "/product/42");

    expect(warnSpy).not.toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  test("matches a catch-all route and binds the remaining segments", () => {
    function Docs() {
      return null;
    }
    const routes = { "/": Home, "/docs/*rest": Docs };
    expect(matchRoute(routes, "/docs/a/b")).toEqual({ component: Docs, params: { rest: "a/b" } });
  });

  test("matches a route with a trailing optional segment, present or absent", () => {
    function Posts() {
      return null;
    }
    const routes = { "/": Home, "/posts/:year/:month?": Posts };
    expect(matchRoute(routes, "/posts/2024")).toEqual({ component: Posts, params: { year: "2024" } });
    expect(matchRoute(routes, "/posts/2024/06")).toEqual({
      component: Posts,
      params: { year: "2024", month: "06" },
    });
  });

  test("a plain dynamic route wins over a same-shaped catch-all route regardless of declaration order", () => {
    function Docs() {
      return null;
    }
    const catchAllFirst = { "/docs/*rest": Docs, "/docs/:id": Product };
    const dynamicFirst = { "/docs/:id": Product, "/docs/*rest": Docs };

    expect(matchRoute(catchAllFirst, "/docs/42")).toEqual({ component: Product, params: { id: "42" } });
    expect(matchRoute(dynamicFirst, "/docs/42")).toEqual({ component: Product, params: { id: "42" } });
  });

  test("warns when a path matches both a plain dynamic route and a catch-all route", () => {
    const warnSpy = spyOn(console, "warn").mockImplementation(() => undefined);
    function Docs() {
      return null;
    }
    const routes = { "/docs/*rest": Docs, "/docs/:id": Product };

    matchRoute(routes, "/docs/42");

    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0]![0]).toContain("/docs/:id");
    expect(warnSpy.mock.calls[0]![0]).toContain("/docs/*rest");
    warnSpy.mockRestore();
  });

  test("a catch-all still matches when nothing more specific does", () => {
    function Docs() {
      return null;
    }
    const routes = { "/docs/:id": Product, "/docs/*rest": Docs };
    expect(matchRoute(routes, "/docs/a/b/c")).toEqual({ component: Docs, params: { rest: "a/b/c" } });
  });
});

describe("routeTier", () => {
  test("static routes are tier 0", () => {
    expect(routeTier("/about")).toBe(0);
    expect(routeTier("/")).toBe(0);
  });

  test("plain dynamic/optional routes are tier 1", () => {
    expect(routeTier("/product/:id")).toBe(1);
    expect(routeTier("/posts/:year/:month?")).toBe(1);
  });

  test("catch-all routes are tier 2, even combined with other dynamic segments", () => {
    expect(routeTier("/docs/*rest")).toBe(2);
    expect(routeTier("/a/:b?/*rest")).toBe(2);
  });
});
