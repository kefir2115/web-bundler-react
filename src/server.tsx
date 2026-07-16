import { Hono } from "hono";
import { renderToReadableStream } from "react-dom/server";
import type { ComponentType } from "react";
import { buildClient } from "@client/clientUtils";
import { HtmlTemplate } from "@pages/html/HtmlTemplate";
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

// Assets here aren't filename-hashed (always script.js/styles.css, not
// script.<hash>.js), so a long max-age would serve stale content after a
// change. ETag + "no-cache" forces a conditional request every time —
// cheap 304 when unchanged, correct fresh content when it isn't.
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

  app.get("/static/script.js", ...assetMiddleware, async (c) => {
    const clientJS = await buildClient();

    return c.text(clientJS, 200, {
      "Content-Type": "application/javascript",
    });
  });

  app.get("/static/styles.css", ...assetMiddleware, (c) => {
    return c.text(scss.getCSSBundle(), 200, {
      "Content-Type": "text/css",
    });
  });

  if (config.dev.hmr.enabled) app.get("/ws", getWebSocket(watcher));

  for (const [routePath, Page] of Object.entries(routes)) {
    app.get(routePath, ...assetMiddleware, async (c) => {
      const stream = await renderToReadableStream(<HtmlTemplate page={<Page />} />);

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
