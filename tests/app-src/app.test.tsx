import { describe, test, expect } from "bun:test";
import { collectRoutes } from "@components/Router";
import { Home } from "../../app-src/pages/Home";
import { About } from "../../app-src/pages/About";
import { Product } from "../../app-src/pages/Product";
import router from "../../app-src/app";

// No DOM registered — importing app.tsx triggers its top-level
// mountRouter(router) call as a real side effect (matching index.tsx's
// `await import(appEntry)` on the server); mountRouter's own
// `typeof document === "undefined"` guard makes this a safe no-op here.
describe("app-src/app.tsx router tree", () => {
  test("declares exactly / -> Home, /about -> About, /product/:id -> Product", () => {
    const routes = collectRoutes(router);
    expect(routes).toEqual({ "/": Home, "/about": About, "/product/:id": Product });
  });

  test("importing the entry module (with its mountRouter side effect) does not throw without a DOM", () => {
    // Already exercised by the top-level import above; this just asserts
    // we got this far without an uncaught exception derailing the file.
    expect(router).toBeDefined();
  });
});
