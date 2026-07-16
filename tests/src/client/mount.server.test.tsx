import { describe, test, expect } from "bun:test";
import { mountRouter } from "@client/mount";
import { Router, Route } from "@components/Router";

function Home() {
  return null;
}

// No DOM registered in this file — typeof document === "undefined" holds,
// exercising mountRouter's server-side no-op guard.
describe("mountRouter (no DOM)", () => {
  test("is a safe no-op when there is no document", () => {
    const router = (
      <Router>
        <Route path="/" component={Home} />
      </Router>
    );
    expect(() => mountRouter(router)).not.toThrow();
  });
});
