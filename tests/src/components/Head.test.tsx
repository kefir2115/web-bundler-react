import { describe, test, expect } from "bun:test";
import { renderHeadForSSR } from "@components/providers/ElementProvider";
import { renderToStaticMarkup } from "react-dom/server";
import { Head } from "@components/Head";

describe("Head", () => {
  test("is just sugar for Portal name=\"head\" — its content is collected by renderHeadForSSR", () => {
    const page = (
      <Head>
        <title>Via Head</title>
      </Head>
    );
    const html = renderToStaticMarkup(<>{renderHeadForSSR(page)}</>);
    expect(html).toBe('<title data-ssr-head="true">Via Head</title>');
  });

  test("Head itself renders nothing inline", () => {
    const html = renderToStaticMarkup(
      <div>
        <Head>
          <title>Not here</title>
        </Head>
      </div>,
    );
    expect(html).toBe("<div></div>");
  });
});
