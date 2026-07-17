import { Hono } from "hono";
import path from "path";
import { renderToReadableStream } from "react-dom/server";
import type { ComponentType } from "react";
import { buildRouteScript, slugFromRoute } from "@build/routeEntries";
import { HtmlTemplate } from "@pages/html/HtmlTemplate";
import { RouteParamsProvider } from "@components/providers/RouteParamsProvider";
import { ScssBundler } from "@client/scss";
import { FileWatcher } from "@utils/watcher";
import { serveStatic, websocket } from "hono/bun";
import { compress } from "hono/compress";
import { etag } from "hono/etag";
import type { MiddlewareHandler } from "hono";
import { getWebSocket } from "@utils/webSocket";
import { config } from "@constants/values";

const compressMiddleware = compress();
const compressIfEnabled: MiddlewareHandler = (c, next) =>
  config.build.compression ? compressMiddleware(c, next) : next();

// styles.css is always fixed-name (not content-hashed like the JS routes
// below), so a long max-age would serve stale content after a change.
// ETag + "no-cache" forces a conditional request every time — cheap 304
// when unchanged, correct fresh content when it isn't. Applied uniformly
// to the hashed JS routes too, for simplicity — dev mode, not worth a
// separate caching policy per route type.
const etagMiddleware = etag();
const cachingIfEnabled: MiddlewareHandler = async (c, next) => {
  if (!config.build.caching) return next();
  await etagMiddleware(c, next);
  c.res.headers.set("Cache-Control", "no-cache");
};

const assetMiddleware = [compressIfEnabled, cachingIfEnabled] as const;

export function createServer(routes: Record<string, ComponentType>) {
  const app = new Hono();
  const scss = new ScssBundler();
  const watcher = new FileWatcher(process.cwd());

  app.get("/static/styles.css", ...assetMiddleware, (c) => {
    return c.text(scss.getCSSBundle(), 200, {
      "Content-Type": "text/css",
    });
  });

  // Same per-route isolation as the production build (see
  // src/build/routeEntries.ts), just rebuilt on every request instead of
  // once — only the requested page's code gets compiled, so a request for
  // /about's script never touches Home's code either. Registered after
  // styles.css so that exact route wins first.
  const routeBySlug = new Map<string, string>();
  for (const routePath of Object.keys(routes)) {
    const slug = slugFromRoute(routePath);
    const existing = routeBySlug.get(slug);
    if (existing) {
      throw new Error(`Routes "${existing}" and "${routePath}" both map to the same script slug "${slug}"`);
    }
    routeBySlug.set(slug, routePath);
  }

  // Filled in by the HTML handler below (which already builds the script
  // to get its real, content-hashed name for the <script src>) so this
  // route doesn't redundantly rebuild what was just built a moment ago —
  // falls back to a fresh build for any other request pattern.
  const scriptCache = new Map<string, Bun.BuildArtifact>();

  app.get("/static/:filename", ...assetMiddleware, async (c) => {
    const filename = c.req.param("filename");
    const cached = scriptCache.get(filename);
    if (cached) {
      return c.text(await cached.text(), 200, { "Content-Type": "application/javascript" });
    }

    const routePath = routeBySlug.get(filename.split(".")[0]!);
    if (!routePath) return c.notFound();

    const artifact = await buildRouteScript(routes, routePath);
    return c.text(await artifact.text(), 200, {
      "Content-Type": "application/javascript",
    });
  });

  if (config.dev.hmr.enabled) app.get("/ws", getWebSocket(watcher));

  for (const [routePath, Page] of Object.entries(routes)) {
    app.get(routePath, ...assetMiddleware, async (c) => {
      const artifact = await buildRouteScript(routes, routePath);
      const scriptPath = artifact.path.replace(/^\.\//, "");
      scriptCache.set(path.basename(scriptPath), artifact);

      const stream = await renderToReadableStream(
        <HtmlTemplate
          page={
            <RouteParamsProvider params={c.req.param()}>
              <Page />
            </RouteParamsProvider>
          }
          script={{ src: `/${scriptPath}`, module: true }}
        />,
      );

      return c.body(stream, 200, {
        "Content-Type": "text/html",
      });
    });
  }

  app.get("/*", ...assetMiddleware, serveStatic({ root: config.build.assetsDir }));

  return {
    fetch: app.fetch,
    port: config.dev.server.port,
    hostname: config.dev.server.host,
    websocket,
  };
}
