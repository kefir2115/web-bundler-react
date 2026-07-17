import { describe, test, expect } from "bun:test";
import { Router, Route, collectRoutes, matchPath, matchRoute } from "@components/Router";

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
    expect(collectRoutes(router)).toEqual({ "/": Home, "/about": About });
  });

  test("collects a single Route child (not wrapped in an array)", () => {
    const router = <Router><Route path="/" component={Home} /></Router>;
    expect(collectRoutes(router)).toEqual({ "/": Home });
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
    expect(collectRoutes(router)).toEqual({ "/": Home });
  });

  test("empty Router (no children) collects no routes", () => {
    const router = <Router>{null}</Router>;
    expect(collectRoutes(router)).toEqual({});
  });

  test("Router with undefined children collects no routes", () => {
    const router = <Router />;
    expect(collectRoutes(router)).toEqual({});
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
    expect(collectRoutes(router)).toEqual({ "/": Home });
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
    expect(collectRoutes(router)).toEqual({ "/": Home });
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
});
