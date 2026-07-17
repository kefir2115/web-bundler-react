import { describe, test, expect } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { renderHeadForSSR } from "@components/providers/ElementProvider";
import { About } from "../../../app-src/pages/About";

describe("About", () => {
  // No "Home" link of its own — <Route layout={SiteLayout}> (see app.tsx)
  // supplies shared nav around it; SiteLayout.test.tsx covers that link.
  test("renders its content", () => {
    const html = renderToStaticMarkup(<About />);
    expect(html).toContain("This is the about page.");
  });

  test("its Head content is collectible via renderHeadForSSR", () => {
    const html = renderToStaticMarkup(<>{renderHeadForSSR(<About />)}</>);
    expect(html).toBe('<title data-ssr-head="true">About — SSR app!</title>');
  });
});
