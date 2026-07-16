import { describe, test, expect } from "bun:test";
import { createServer } from "@server";

function Home() {
  return <span>home content</span>;
}
function About() {
  return <span>about content</span>;
}

function testServer() {
  return createServer({ "/": Home, "/about": About });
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

  test("GET /static/script.js returns the built client bundle", async () => {
    const server = testServer();
    const res = await server.fetch(new Request("http://localhost/static/script.js"));

    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/javascript");
    const body = await res.text();
    expect(body.length).toBeGreaterThan(0);
  }, 10000);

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
