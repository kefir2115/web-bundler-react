import { describe, test, expect } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { renderHeadForSSR } from "@components/providers/ElementProvider";
import { RouteParamsProvider } from "@components/providers/RouteParamsProvider";
import { Product } from "../../../app-src/pages/Product";

describe("Product", () => {
  test("renders the :id param from useParams and the link back to /", () => {
    const html = renderToStaticMarkup(
      <RouteParamsProvider params={{ id: "42" }}>
        <Product />
      </RouteParamsProvider>,
    );
    expect(html).toContain("Viewing product #42");
    expect(html).toContain('href="/"');
  });

  test("its Head content is collectible via renderHeadForSSR", () => {
    const html = renderToStaticMarkup(
      <>
        {renderHeadForSSR(
          <RouteParamsProvider params={{ id: "42" }}>
            <Product />
          </RouteParamsProvider>,
        )}
      </>,
    );
    expect(html).toBe('<title data-ssr-head="true">Product 42 — SSR app!</title>');
  });
});
