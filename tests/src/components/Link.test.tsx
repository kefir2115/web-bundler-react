import { describe, test, expect } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Link } from "@components/Link";

// No DOM registered in this file — server-render code path. Link must
// render a plain, working <a href> so it degrades correctly with zero JS
// (SSR, no-JS clients) — navigation.ts's click interception is a pure
// progressive enhancement on top of this, never a replacement for it.

describe("Link", () => {
  test("renders a real <a href> pointing at `to`", () => {
    const html = renderToStaticMarkup(<Link to="/about">About</Link>);
    expect(html).toContain('href="/about"');
    expect(html).toContain("About");
  });

  test("marks itself with data-client-link so navigation.ts can find it", () => {
    const html = renderToStaticMarkup(<Link to="/about">About</Link>);
    expect(html).toContain('data-client-link="true"');
  });

  test("forwards other anchor props", () => {
    const html = renderToStaticMarkup(
      <Link to="/about" className="nav-link" title="Go to about">
        About
      </Link>,
    );
    expect(html).toContain('class="nav-link"');
    expect(html).toContain('title="Go to about"');
  });
});
