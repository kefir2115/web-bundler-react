import { describe, test, expect } from "bun:test";
import { renderToString } from "react-dom/server";
import { HtmlTemplate } from "@pages/html/HtmlTemplate";
import { Head } from "@components/Head";

function Page() {
  return (
    <div>
      <Head>
        <title>Page Title</title>
      </Head>
      <span>page body</span>
    </div>
  );
}

describe("HtmlTemplate", () => {
  test("renders the page content inside #root", () => {
    const html = renderToString(<HtmlTemplate page={<Page />} isDev={false} />);
    expect(html).toContain('<div id="root">');
    expect(html).toContain("page body");
  });

  test("splices the page's Head content into <head>", () => {
    const html = renderToString(<HtmlTemplate page={<Page />} isDev={false} />);
    expect(html).toContain('<title data-ssr-head="true">Page Title</title>');
    const headIndex = html.indexOf("<head");
    const bodyIndex = html.indexOf("<body");
    const titleIndex = html.indexOf("<title");
    expect(titleIndex).toBeGreaterThan(headIndex);
    expect(titleIndex).toBeLessThan(bodyIndex);
  });

  test("always includes the stylesheet link and the deferred client script tag", () => {
    const html = renderToString(<HtmlTemplate page={<Page />} isDev={false} />);
    expect(html).toContain('<link rel="stylesheet" href="/static/styles.css"');
    expect(html).toContain('<script src="/static/script.js" defer=""');
  });

  test("isDev=false does not inline the dev HMR script", () => {
    const html = renderToString(<HtmlTemplate page={<Page />} isDev={false} />);
    expect(html).not.toContain("WebSocket(");
  });

  test("isDev=true inlines the dev HMR script content", () => {
    const html = renderToString(<HtmlTemplate page={<Page />} isDev={true} />);
    expect(html).toContain("WebSocket(");
    expect(html).toContain("VERIFIED_REACT_VERSION");
  });

  test("a page with no Head content renders without a title, no crash", () => {
    function NoHead() {
      return <span>no head here</span>;
    }
    const html = renderToString(<HtmlTemplate page={<NoHead />} isDev={false} />);
    expect(html).not.toContain("<title");
    expect(html).toContain("no head here");
  });
});
