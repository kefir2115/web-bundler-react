import { describe, test, expect } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { RouteParamsProvider } from "@components/providers/RouteParamsProvider";
import { Posts } from "../../../app-src/pages/Posts";

describe("Posts", () => {
  test("renders only :year when the optional segments are absent", () => {
    const html = renderToStaticMarkup(
      <RouteParamsProvider params={{ year: "2024" }}>
        <Posts />
      </RouteParamsProvider>,
    );
    expect(html).toContain("Posts for 2024");
  });

  test("renders :year/:month when only :day is absent", () => {
    const html = renderToStaticMarkup(
      <RouteParamsProvider params={{ year: "2024", month: "06" }}>
        <Posts />
      </RouteParamsProvider>,
    );
    expect(html).toContain("Posts for 2024/06");
  });

  test("renders :year/:month/:day when all three are present", () => {
    const html = renderToStaticMarkup(
      <RouteParamsProvider params={{ year: "2024", month: "06", day: "15" }}>
        <Posts />
      </RouteParamsProvider>,
    );
    expect(html).toContain("Posts for 2024/06/15");
  });
});
