import { describe, test, expect } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { renderHeadForSSR } from "@components/providers/ElementProvider";
import { SearchParamsProvider } from "@components/providers/SearchParamsProvider";
import { Home } from "../../../app-src/pages/Home";

describe("Home (SSR)", () => {
  test("renders the counter starting at 0 and the link to /about", () => {
    const html = renderToStaticMarkup(<Home />);
    expect(html).toContain("Click me (0)");
    expect(html).toContain('href="/about"');
    expect(html).toContain("Hi from SSR!");
  });

  test("does not show a referrer line without a ?ref query param", () => {
    const html = renderToStaticMarkup(<Home />);
    expect(html).not.toContain("Referred by:");
  });

  test("shows the referrer from ?ref, read via useSearchParams", () => {
    const html = renderToStaticMarkup(
      <SearchParamsProvider search="?ref=newsletter">
        <Home />
      </SearchParamsProvider>,
    );
    expect(html).toContain("Referred by: newsletter");
  });

  test("its Head content is collectible via renderHeadForSSR", () => {
    const html = renderToStaticMarkup(<>{renderHeadForSSR(<Home />)}</>);
    expect(html).toBe('<title data-ssr-head="true">SSR app!</title>');
  });
});
