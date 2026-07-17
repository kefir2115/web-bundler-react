import { describe, test, expect } from "bun:test";
import { collectRoutes } from "@components/Router";
import { Home } from "../../app-src/pages/Home";
import { About } from "../../app-src/pages/About";
import { Product } from "../../app-src/pages/Product";
import { Docs } from "../../app-src/pages/Docs";
import { Posts } from "../../app-src/pages/Posts";
import { NotFound } from "../../app-src/pages/NotFound";
import { SiteLayout } from "../../app-src/layouts/SiteLayout";
import router from "../../app-src/app";

describe("app-src/app.tsx router tree", () => {
  test("declares the full expected route table", () => {
    const { routes, notFoundPath } = collectRoutes(router);
    expect(routes).toEqual({
      "/": Home,
      "/about": About,
      "/product/:id": Product,
      "/docs/*rest": Docs,
      "/posts/:year/:month?/:day?": Posts,
      "/404": NotFound,
    });
    expect(notFoundPath).toBe("/404");
  });

  test("/about and /docs/*rest use SiteLayout; other routes don't", () => {
    const { layouts } = collectRoutes(router);
    expect(layouts).toEqual({
      "/about": SiteLayout,
      "/docs/*rest": SiteLayout,
    });
  });

  test("importing the entry module does not throw", () => {
    expect(router).toBeDefined();
  });
});
