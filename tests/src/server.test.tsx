import { describe, test, expect } from "bun:test";
import { createServer } from "@server";
import { useParams } from "@components/providers/RouteParamsProvider";
import { useSearchParams } from "@components/providers/SearchParamsProvider";
import type { ReactNode } from "react";

function Home() {
  const searchParams = useSearchParams();
  return <span>{`home content ref=${searchParams.get("ref") ?? "none"}`}</span>;
}
function About() {
  return <span>about content</span>;
}
function SiteLayout({ children }: { children?: ReactNode }) {
  return (
    <div>
      <span>layout chrome</span>
      {children}
    </div>
  );
}
function Product() {
  const { id } = useParams<{ id: string }>();
  return <span>{`product ${id}`}</span>;
}
function Docs() {
  const { rest } = useParams<{ rest: string }>();
  return <span>{`docs ${rest}`}</span>;
}
function Posts() {
  const { year, month } = useParams<{ year: string; month?: string }>();
  return <span>{`posts ${year}${month ? `/${month}` : ""}`}</span>;
}
function NotFound() {
  return <span>page not found</span>;
}

function testServer() {
  return createServer({
    "/": Home,
    "/about": About,
    "/product/:id": Product,
    "/docs/*rest": Docs,
    "/posts/:year/:month?": Posts,
  });
}

function testServerWithNotFound() {
  return createServer(
    { "/": Home, "/about": About, "/404": NotFound },
    "/404",
  );
}

function testServerWithLayout() {
  return createServer(
    { "/": Home, "/about": About },
    undefined,
    { "/about": SiteLayout },
  );
}

describe("createServer routing", () => {
  test("GET / renders the matching page's SSR HTML", async () => {
    const server = testServer();
    const res = await server.fetch(new Request("http://localhost/"));
    const body = await res.text();

    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("text/html");
    expect(body).toContain("home content");
    expect(body).toContain('<div id="root">');
  });

  test("GET /about renders the About page, not Home", async () => {
    const server = testServer();
    const res = await server.fetch(new Request("http://localhost/about"));
    const body = await res.text();

    expect(res.status).toBe(200);
    expect(body).toContain("about content");
    expect(body).not.toContain("home content");
  });

  function scriptSrcFrom(html: string): string {
    const match = /<script[^>]*src="([^"]+)"[^>]*type="module"/.exec(html);
    if (!match) throw new Error(`No module script tag found in: ${html}`);
    return match[1]!;
  }

  test("GET / embeds a content-hashed script src, and that URL serves real JS", async () => {
    const server = testServer();
    const html = await (await server.fetch(new Request("http://localhost/"))).text();
    const src = scriptSrcFrom(html);

    // Content-hashed (build/routeEntries.ts's buildClient naming), not the
    // fixed "script.js" of before — e.g. /static/index.ab12cd34.js.
    expect(src).toMatch(/^\/static\/index\.[^/]+\.js$/);

    const res = await server.fetch(new Request(`http://localhost${src}`));
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/javascript");
    expect((await res.text()).length).toBeGreaterThan(0);
  }, 10000);

  test("/ and /about embed distinct script URLs serving distinct bundles", async () => {
    const server = testServer();
    const [homeHtml, aboutHtml] = await Promise.all([
      (await server.fetch(new Request("http://localhost/"))).text(),
      (await server.fetch(new Request("http://localhost/about"))).text(),
    ]);
    const homeSrc = scriptSrcFrom(homeHtml);
    const aboutSrc = scriptSrcFrom(aboutHtml);
    expect(homeSrc).not.toBe(aboutSrc);

    const [homeJs, aboutJs] = await Promise.all([
      (await server.fetch(new Request(`http://localhost${homeSrc}`))).text(),
      (await server.fetch(new Request(`http://localhost${aboutSrc}`))).text(),
    ]);
    expect(homeJs).not.toBe(aboutJs);
  }, 10000);

  test("GET /product/42 renders Product with the :id param resolved via useParams", async () => {
    const server = testServer();
    const res = await server.fetch(new Request("http://localhost/product/42"));
    const body = await res.text();

    expect(res.status).toBe(200);
    expect(body).toContain("product 42");
  });

  test("GET /product/7 and /product/42 render distinct param values from the same route", async () => {
    const server = testServer();
    const [seven, fortyTwo] = await Promise.all([
      (await server.fetch(new Request("http://localhost/product/7"))).text(),
      (await server.fetch(new Request("http://localhost/product/42"))).text(),
    ]);

    expect(seven).toContain("product 7");
    expect(fortyTwo).toContain("product 42");
  });

  test("GET /docs/a/b/c renders Docs with the catch-all *rest joined via useParams", async () => {
    const server = testServer();
    const res = await server.fetch(new Request("http://localhost/docs/a/b/c"));
    const body = await res.text();

    expect(res.status).toBe(200);
    expect(body).toContain("docs a/b/c");
  });

  test("a plain dynamic route wins over a same-shaped catch-all route on the real server, regardless of declaration order", async () => {
    // Reuses this file's own Product/Docs (real on-disk backing files
    // required — see resolveEntryPaths' component.name -> file lookup) at
    // an overlapping "/docs/..." shape: Product renders "product :id" via
    // its own :id param, Docs renders "docs :rest" via its own catch-all
    // param, so whichever one actually served the request is unambiguous
    // from the body alone. Declared catch-all first — Hono itself resolves
    // two of its own overlapping dynamic patterns by *registration* order,
    // not specificity (confirmed directly), so this pins that createServer
    // registers routes in tier order rather than raw declaration order.
    const server = createServer({ "/docs/*rest": Docs, "/docs/:id": Product });
    const res = await server.fetch(new Request("http://localhost/docs/42"));
    const body = await res.text();

    expect(res.status).toBe(200);
    expect(body).toContain("product 42");
    // Not "docs" generally — the generated script's slug legitimately
    // contains "docs" (slugFromRoute("/docs/:id") -> "$docs-id") — just not
    // Docs' own rendered output, which would appear as "docs 42" if the
    // catch-all had wrongly won instead.
    expect(body).not.toContain("docs 42");
  });

  test("GET /docs (no trailing segment) 404s — the catch-all needs at least one segment", async () => {
    const server = testServer();
    const res = await server.fetch(new Request("http://localhost/docs"));

    expect(res.status).toBe(404);
  });

  test("GET /posts/2024 renders Posts with only :year (the optional :month is absent)", async () => {
    const server = testServer();
    const res = await server.fetch(new Request("http://localhost/posts/2024"));
    const body = await res.text();

    expect(res.status).toBe(200);
    expect(body).toContain("posts 2024");
  });

  test("GET /posts/2024/06 renders Posts with both :year and the optional :month", async () => {
    const server = testServer();
    const res = await server.fetch(new Request("http://localhost/posts/2024/06"));
    const body = await res.text();

    expect(res.status).toBe(200);
    expect(body).toContain("posts 2024/06");
  });

  test("GET /static/no-such-route.js 404s", async () => {
    const server = testServer();
    const res = await server.fetch(new Request("http://localhost/static/no-such-route.js"));

    expect(res.status).toBe(404);
  });

  test("routes that would collide on the same script slug fail loudly at server creation", () => {
    expect(() => createServer({ "/": Home, "/index": About })).toThrow(/same script slug/);
  });

  test("two dynamic routes that collide on the same script slug fail loudly too, not just static-vs-static", () => {
    // slugFromRoute strips ":"/"*" before joining, so a required dynamic
    // segment and a catch-all with the same name produce the identical
    // "$docs-rest" slug — this is the dynamic-vs-dynamic case the $-prefix
    // fix (FIXES.md) didn't itself protect against, since both sides are
    // already dynamic.
    expect(() => createServer({ "/docs/:rest": Docs, "/docs/*rest": Docs })).toThrow(/same script slug/);
  });

  test("GET /static/styles.css returns the compiled CSS", async () => {
    const server = testServer();
    const res = await server.fetch(new Request("http://localhost/static/styles.css"));

    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("text/css");
  });

  test("a path with no matching route and no matching static asset 404s", async () => {
    const server = testServer();
    const res = await server.fetch(new Request("http://localhost/this-route-does-not-exist"));

    expect(res.status).toBe(404);
  });

  test("with a notFoundPath, an unmatched path renders that route's page with a 404 status", async () => {
    const server = testServerWithNotFound();
    const res = await server.fetch(new Request("http://localhost/this-route-does-not-exist"));
    const body = await res.text();

    expect(res.status).toBe(404);
    expect(res.headers.get("Content-Type")).toBe("text/html");
    expect(body).toContain("page not found");
  });

  test("the notFoundPath route still renders normally (200) when visited directly", async () => {
    const server = testServerWithNotFound();
    const res = await server.fetch(new Request("http://localhost/404"));
    const body = await res.text();

    expect(res.status).toBe(200);
    expect(body).toContain("page not found");
  });

  test("GET /?ref=newsletter exposes the query string via useSearchParams", async () => {
    const server = testServer();
    const res = await server.fetch(new Request("http://localhost/?ref=newsletter"));
    const body = await res.text();

    expect(res.status).toBe(200);
    expect(body).toContain("ref=newsletter");
  });

  test("GET / with no query string: useSearchParams sees no ref", async () => {
    const server = testServer();
    const res = await server.fetch(new Request("http://localhost/"));
    const body = await res.text();

    expect(body).toContain("ref=none");
  });

  test("a route with a layout renders wrapped in it", async () => {
    const server = testServerWithLayout();
    const res = await server.fetch(new Request("http://localhost/about"));
    const body = await res.text();

    expect(res.status).toBe(200);
    expect(body).toContain("layout chrome");
    expect(body).toContain("about content");
  });

  test("a route without a layout does not get wrapped, even when other routes have one", async () => {
    const server = testServerWithLayout();
    const res = await server.fetch(new Request("http://localhost/"));
    const body = await res.text();

    expect(body).not.toContain("layout chrome");
  });

  test("a real static asset (image.png) is served through the catch-all route", async () => {
    const server = testServer();
    const res = await server.fetch(new Request("http://localhost/image.png"));

    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("image/png");
  });

  test("gzip compression is applied when the client accepts it (real config: compression on)", async () => {
    const server = testServer();
    const res = await server.fetch(
      new Request("http://localhost/", { headers: { "Accept-Encoding": "gzip" } }),
    );

    expect(res.headers.get("Content-Encoding")).toBe("gzip");
  });

  test("ETag + Cache-Control: no-cache are set, and a conditional request 304s (real config: caching on)", async () => {
    const server = testServer();
    const first = await server.fetch(new Request("http://localhost/static/styles.css"));
    const etag = first.headers.get("ETag");

    expect(etag).not.toBeNull();
    expect(first.headers.get("Cache-Control")).toBe("no-cache");

    const second = await server.fetch(
      new Request("http://localhost/static/styles.css", {
        headers: { "If-None-Match": etag! },
      }),
    );
    expect(second.status).toBe(304);
  });

  test("createServer returns the real configured port/hostname", () => {
    const server = testServer();
    expect(typeof server.port).toBe("number");
    expect(typeof server.hostname).toBe("string");
  });

  test("an empty routes object still boots a server that serves static assets", async () => {
    const server = createServer({});
    const res = await server.fetch(new Request("http://localhost/image.png"));
    expect(res.status).toBe(200);
  });

  test("/ws upgrades to a real WebSocket connection", async () => {
    // Hono's upgradeWebSocket needs a real Bun server context
    // (server.upgrade(...) internally) — plain server.fetch() doesn't
    // provide one, so this needs an actual Bun.serve() instance.
    const bunServer = Bun.serve({ ...testServer(), port: 0 });
    try {
      const opened = new Promise<void>((resolve, reject) => {
        const ws = new WebSocket(`ws://${bunServer.hostname}:${bunServer.port}/ws`);
        ws.onopen = () => {
          ws.close();
          resolve();
        };
        ws.onerror = () => reject(new Error("WebSocket connection failed"));
      });
      await expect(opened).resolves.toBeUndefined();
    } finally {
      bunServer.stop(true);
    }
  }, 10000);
});
