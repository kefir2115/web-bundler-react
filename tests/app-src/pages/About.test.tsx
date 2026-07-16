import { describe, test, expect } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { renderHeadForSSR } from "@components/providers/ElementProvider";
import { About } from "../../../app-src/pages/About";

describe("About", () => {
  test("renders its content and the link back to /", () => {
    const html = renderToStaticMarkup(<About />);
    expect(html).toContain("This is the about page.");
    expect(html).toContain('href="/"');
  });

  test("its Head content is collectible via renderHeadForSSR", () => {
    const html = renderToStaticMarkup(<>{renderHeadForSSR(<About />)}</>);
    expect(html).toBe('<title data-ssr-head="true">About — SSR app!</title>');
  });
});
