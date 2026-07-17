import { describe, test, expect } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { SearchParamsProvider, useSearchParams } from "@components/providers/SearchParamsProvider";

// No DOM registered in this file — server-render code path.

function ShowTag() {
  const searchParams = useSearchParams();
  return <span>{searchParams.get("tag") ?? "none"}</span>;
}

describe("SearchParamsProvider / useSearchParams", () => {
  test("useSearchParams reads a single value from the nearest provider", () => {
    const html = renderToStaticMarkup(
      <SearchParamsProvider search="?tag=react">
        <ShowTag />
      </SearchParamsProvider>,
    );
    expect(html).toContain("react");
  });

  test("returns a real URLSearchParams — repeated keys work via getAll", () => {
    function ShowTags() {
      const searchParams = useSearchParams();
      return <span>{searchParams.getAll("tag").join(",")}</span>;
    }
    const html = renderToStaticMarkup(
      <SearchParamsProvider search="?tag=a&tag=b">
        <ShowTags />
      </SearchParamsProvider>,
    );
    expect(html).toContain("a,b");
  });

  test("defaults to an empty URLSearchParams outside any provider", () => {
    function ShowSize() {
      return <span>{[...useSearchParams()].length}</span>;
    }
    expect(renderToStaticMarkup(<ShowSize />)).toContain("0");
  });

  test("an empty search string yields no entries", () => {
    const html = renderToStaticMarkup(
      <SearchParamsProvider search="">
        <ShowTag />
      </SearchParamsProvider>,
    );
    expect(html).toContain("none");
  });
});
