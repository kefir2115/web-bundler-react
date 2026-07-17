import { Hono } from "hono";
import path from "path";
import { renderToReadableStream } from "react-dom/server";
import type { ComponentType } from "react";
import { buildRouteScript, slugFromRoute } from "@build/routeEntries";
import { HtmlTemplate } from "@pages/html/HtmlTemplate";
import { RouteParamsProvider } from "@components/providers/RouteParamsProvider";
import { SearchParamsProvider } from "@components/providers/SearchParamsProvider";
import { routeTier, toHonoPattern, type LayoutComponent } from "@components/Router";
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

export function createServer(
  routes: Record<string, ComponentType>,
  notFoundPath?: string,
  layouts: Record<string, LayoutComponent> = {},
) {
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

    const artifact = await buildRouteScript(routes, routePath, layouts);
    return c.text(await artifact.text(), 200, {
      "Content-Type": "application/javascript",
    });
  });

  if (config.dev.hmr.enabled) app.get("/ws", getWebSocket(watcher));

  // Registration order is match order for two of Hono's own overlapping
  // dynamic patterns (confirmed directly — it does not resolve by
  // specificity on its own), so routes are registered most-specific tier
  // first: static, then plain dynamic (":id"), then catch-all ("*rest").
  // Otherwise "/docs/:id" and "/docs/*rest" would silently resolve by
  // whichever happened to be declared first in app.tsx.
  const orderedRoutes = Object.entries(routes).sort(([a], [b]) => routeTier(a) - routeTier(b));

  for (const [routePath, Page] of orderedRoutes) {
    const Layout = layouts[routePath];

    app.get(toHonoPattern(routePath), ...assetMiddleware, async (c) => {
      const artifact = await buildRouteScript(routes, routePath, layouts);
      const scriptPath = artifact.path.replace(/^\.\//, "");
      scriptCache.set(path.basename(scriptPath), artifact);

      const page = Layout ? (
        <Layout>
          <Page />
        </Layout>
      ) : (
        <Page />
      );

      // renderToReadableStream's returned promise resolves once the "shell"
      // (everything outside a Suspense boundary) is ready, and rejects if
      // the shell itself throws — a component error above/outside any
      // Suspense boundary, not caught by a React error boundary, would
      // otherwise reject here, propagate out of this handler, and hit Hono's
      // own default error handling (a bare stack trace, generic 500). Caught
      // explicitly instead so the response is at least a real, on-brand 500
      // — page-content errors deep enough to be caught by a React error
      // boundary (see app-src/components/ErrorBoundary.tsx) render fine
      // without ever reaching this catch, same as a normal request.
      const stream = await renderToReadableStream(
        <HtmlTemplate
          page={
            <RouteParamsProvider params={c.req.param()}>
              <SearchParamsProvider search={new URL(c.req.url).search}>{page}</SearchParamsProvider>
            </RouteParamsProvider>
          }
          script={{ src: `/${scriptPath}`, module: true }}
        />,
        { onError: (error) => console.error(`[SSR] "${routePath}" failed to render:`, error) },
      ).catch((error) => {
        console.error(`[SSR] "${routePath}" shell failed to render:`, error);
        return null;
      });

      if (!stream) return c.text("Internal Server Error", 500);

      return c.body(stream, 200, {
        "Content-Type": "text/html",
      });
    });
  }

  app.get("/*", ...assetMiddleware, serveStatic({ root: config.build.assetsDir }));

  // Fires when nothing above matched — no declared route, no static asset.
  // Renders the same page + script as a direct visit to notFoundPath would
  // (reusing buildRouteScript's own build/cache), just with a real 404
  // status instead of 200.
  const NotFoundPage = notFoundPath ? routes[notFoundPath] : undefined;
  const NotFoundLayout = notFoundPath ? layouts[notFoundPath] : undefined;
  if (notFoundPath && NotFoundPage) {
    app.notFound(async (c) => {
      const artifact = await buildRouteScript(routes, notFoundPath, layouts);
      const scriptPath = artifact.path.replace(/^\.\//, "");

      const page = NotFoundLayout ? (
        <NotFoundLayout>
          <NotFoundPage />
        </NotFoundLayout>
      ) : (
        <NotFoundPage />
      );

      const stream = await renderToReadableStream(
        <HtmlTemplate
          page={<SearchParamsProvider search={new URL(c.req.url).search}>{page}</SearchParamsProvider>}
          script={{ src: `/${scriptPath}`, module: true }}
        />,
        { onError: (error) => console.error(`[SSR] notFound route "${notFoundPath}" failed to render:`, error) },
      ).catch((error) => {
        console.error(`[SSR] notFound route "${notFoundPath}" shell failed to render:`, error);
        return null;
      });

      if (!stream) return c.text("Internal Server Error", 500);

      return c.body(stream, 404, {
        "Content-Type": "text/html",
      });
    });
  }

  return {
    fetch: app.fetch,
    port: config.dev.server.port,
    hostname: config.dev.server.host,
    websocket,
  };
}
