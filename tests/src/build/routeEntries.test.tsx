import { describe, test, expect } from "bun:test";
import { slugFromRoute, buildRouteScript } from "@build/routeEntries";
import { Home } from "../../../app-src/pages/Home";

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

  test("dynamic segments keep the static parts, colon stripped", () => {
    expect(slugFromRoute("/product/:id")).toBe("product-id");
  });
});

describe("buildRouteScript", () => {
  test("throws loudly for a route not present in the given route table", async () => {
    await expect(buildRouteScript({ "/": Home }, "/does-not-exist")).rejects.toThrow(/Unknown route/);
  });
});
