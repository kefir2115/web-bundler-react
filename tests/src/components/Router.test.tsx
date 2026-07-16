import { describe, test, expect } from "bun:test";
import { Router, Route, collectRoutes } from "@components/Router";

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
