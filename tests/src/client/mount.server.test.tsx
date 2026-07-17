import { describe, test, expect } from "bun:test";
import { hydratePage } from "@client/mount";

function Home() {
  return null;
}

// No DOM registered in this file — typeof document === "undefined" holds,
// exercising hydratePage's server-side no-op guard.
describe("hydratePage (no DOM)", () => {
  test("is a safe no-op when there is no document", () => {
    expect(() => hydratePage(Home)).not.toThrow();
  });

  test("is a safe no-op when there is no document, even with a route pattern", () => {
    expect(() => hydratePage(Home, "/product/:id")).not.toThrow();
  });
});
