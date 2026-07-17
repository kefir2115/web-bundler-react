import { describe, test, expect } from "bun:test";
import { slugFromRoute, buildRouteScript } from "@build/routeEntries";
import { Home } from "../../../app-src/pages/Home";
import { About } from "../../../app-src/pages/About";
import { SiteLayout } from "../../../app-src/layouts/SiteLayout";
import type { ComponentType } from "react";

function anonymousComponent(): ComponentType {
  return () => null;
}

describe("slugFromRoute", () => {
  test("root path maps to index", () => {
    expect(slugFromRoute("/")).toBe("index");
  });

  test("a static path maps to its own name", () => {
    expect(slugFromRoute("/about")).toBe("about");
  });

  test("nested static segments join on -", () => {
    expect(slugFromRoute("/blog/post")).toBe("blog-post");
  });

  test("dynamic segments keep the static parts, colon stripped, and get a reserved $ prefix", () => {
    expect(slugFromRoute("/product/:id")).toBe("$product-id");
  });

  test("multiple dynamic segments still get a single leading $", () => {
    expect(slugFromRoute("/users/:userId/posts/:postId")).toBe("$users-userId-posts-postId");
  });

  test("a dynamic route's $ prefix can never collide with a same-shaped static route's slug", () => {
    expect(slugFromRoute("/product/:id")).not.toBe(slugFromRoute("/product-id"));
  });

  test("catch-all segments keep the static parts, * stripped, and get a reserved $ prefix", () => {
    expect(slugFromRoute("/docs/*rest")).toBe("$docs-rest");
  });

  test("optional segments keep the static parts, ? stripped, and get a reserved $ prefix", () => {
    expect(slugFromRoute("/posts/:year/:month?")).toBe("$posts-year-month");
  });
});

describe("buildRouteScript", () => {
  test("throws loudly for a route not present in the given route table", async () => {
    await expect(buildRouteScript({ "/": Home }, "/does-not-exist")).rejects.toThrow(/Unknown route/);
  });

  // resolveEntryPaths' export-name -> file map is cached across calls (see
  // routeEntries.ts) so dev mode isn't re-globbing/re-transpiling app-src/
  // on every request — this pins that repeated calls for the same route
  // keep resolving correctly against that cache, not just the first one.
  test("resolves the same route correctly across repeated calls (cached export-name map)", async () => {
    const first = await buildRouteScript({ "/": Home }, "/");
    const second = await buildRouteScript({ "/": Home }, "/");

    expect(first).toBeTruthy();
    expect(second).toBeTruthy();
  }, 10000);

  test("builds successfully when the route has a layout (resolves the layout's file too)", async () => {
    const artifact = await buildRouteScript({ "/about": About }, "/about", { "/about": SiteLayout });
    expect(artifact).toBeTruthy();

    const code = await artifact.text();
    // Real, on-disk Home/About are the only bundle-able backing files here —
    // SiteLayout itself imports Link, so its presence in the bundle is a
    // decent proxy for "the layout's file was actually found and included",
    // not just "the page built without immediately throwing".
    expect(code).toContain("SiteLayout");
  }, 10000);

  test("throws loudly when a route's declared layout has no matching file/export", async () => {
    function GhostLayout() {
      return null;
    }
    await expect(
      buildRouteScript({ "/about": About }, "/about", { "/about": GhostLayout }),
    ).rejects.toThrow(/GhostLayout/);
  }, 10000);

  test("throws loudly for an anonymous route component instead of a confusing lookup failure", async () => {
    // Returned from a function rather than assigned directly, so JS's own
    // name-inference (`const Anon = () => ...` would still get "Anon" from
    // the assignment) never kicks in — genuinely anonymous, the same shape
    // as an inline `component={() => ...}`.
    const Anon = anonymousComponent();
    await expect(buildRouteScript({ "/": Anon }, "/")).rejects.toThrow(/anonymous component/);
  }, 10000);

  test("throws loudly for an anonymous layout component", async () => {
    const AnonLayout = anonymousComponent();
    await expect(
      buildRouteScript({ "/about": About }, "/about", { "/about": AnonLayout }),
    ).rejects.toThrow(/anonymous component/);
  }, 10000);
});
