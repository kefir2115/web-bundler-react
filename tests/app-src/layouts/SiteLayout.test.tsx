import { describe, test, expect } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { SiteLayout } from "../../../app-src/layouts/SiteLayout";

describe("SiteLayout", () => {
  test("renders its nav (Home/About links), children, and footer", () => {
    const html = renderToStaticMarkup(
      <SiteLayout>
        <span>page content</span>
      </SiteLayout>,
    );
    expect(html).toContain('href="/"');
    expect(html).toContain('href="/about"');
    expect(html).toContain("page content");
    expect(html).toContain("SiteLayout footer");
  });

  test("nav links are client-nav enabled (data-client-link)", () => {
    const html = renderToStaticMarkup(<SiteLayout>content</SiteLayout>);
    expect(html).toContain('data-client-link="true"');
  });
});
