import { describe, test, expect } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { RouteParamsProvider, useParams } from "@components/providers/RouteParamsProvider";

// No DOM registered in this file — server-render code path.

function ShowId() {
  const { id } = useParams<{ id: string }>();
  return <span>{id}</span>;
}

describe("RouteParamsProvider / useParams", () => {
  test("useParams reads the value supplied by the nearest provider", () => {
    const html = renderToStaticMarkup(
      <RouteParamsProvider params={{ id: "42" }}>
        <ShowId />
      </RouteParamsProvider>,
    );
    expect(html).toContain("42");
  });

  test("useParams defaults to an empty object outside any provider", () => {
    function ShowKeys() {
      return <span>{Object.keys(useParams()).length}</span>;
    }
    expect(renderToStaticMarkup(<ShowKeys />)).toContain("0");
  });
});
