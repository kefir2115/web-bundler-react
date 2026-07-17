import { describe, test, expect } from "bun:test";
import { withPublicPath } from "@utils/publicPath";

describe("withPublicPath", () => {
  test("empty publicPath is a no-op (default, root-relative URLs)", () => {
    expect(withPublicPath("", "/static/app.js")).toBe("/static/app.js");
  });

  test("prefixes a root-relative src with the given origin", () => {
    expect(withPublicPath("https://cdn.example.com", "/static/app.js")).toBe(
      "https://cdn.example.com/static/app.js",
    );
  });

  test("a trailing slash on publicPath doesn't produce a doubled slash", () => {
    expect(withPublicPath("https://cdn.example.com/", "/static/app.js")).toBe(
      "https://cdn.example.com/static/app.js",
    );
  });

  test("works with a sub-path publicPath too, not just a bare origin", () => {
    expect(withPublicPath("https://cdn.example.com/assets", "/static/app.js")).toBe(
      "https://cdn.example.com/assets/static/app.js",
    );
  });
});
