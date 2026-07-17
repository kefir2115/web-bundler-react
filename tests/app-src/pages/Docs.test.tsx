import { describe, test, expect } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { renderHeadForSSR } from "@components/providers/ElementProvider";
import { RouteParamsProvider } from "@components/providers/RouteParamsProvider";
import { Docs } from "../../../app-src/pages/Docs";

describe("Docs", () => {
  // No "Home" link of its own — <Route layout={SiteLayout}> (see app.tsx)
  // supplies shared nav around it; SiteLayout.test.tsx covers that link.
  test("renders the catch-all :rest param (joined multi-segment path)", () => {
    const html = renderToStaticMarkup(
      <RouteParamsProvider params={{ rest: "getting-started/install" }}>
        <Docs />
      </RouteParamsProvider>,
    );
    expect(html).toContain("Docs page for &quot;getting-started/install&quot;");
  });

  test("its Head content is collectible via renderHeadForSSR", () => {
    const html = renderToStaticMarkup(
      <>
        {renderHeadForSSR(
          <RouteParamsProvider params={{ rest: "intro" }}>
            <Docs />
          </RouteParamsProvider>,
        )}
      </>,
    );
    expect(html).toBe('<title data-ssr-head="true">Docs: intro — SSR app!</title>');
  });
});
