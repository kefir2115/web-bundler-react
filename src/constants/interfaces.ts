import { z } from "zod";

export const configSchema = z.object({
  main: z.string(),
  build: z.object({
    outDir: z.string(),
    assetsDir: z.string(),
    minify: z.boolean(),
    staticFiles: z.boolean(),
    compression: z.boolean(),
    caching: z.boolean(),
    // Prefixed onto every emitted <script src>/<link href> pointing at
    // /static/* (both server.tsx's live routes and build/index.tsx's static
    // HTML), so a deployment can serve JS/CSS from a CDN origin instead of
    // the app's own server. "" (default) keeps today's root-relative URLs —
    // mutually exclusive with build.staticFiles' file://-relative rewriting
    // (an absolute CDN origin makes that rewriting meaningless), so a
    // project should only set one of the two.
    publicPath: z.string(),
  }),
  scss: z.object({
    include: z.array(z.string()),
    exclude: z.array(z.string()),
  }),
  dev: z.object({
    server: z.object({
      port: z.number(),
      host: z.string(),
    }),
    hmr: z.object({
      enabled: z.boolean(),
      debounceMs: z.number(),
    }),
    watcher: z.object({
      ignore: z.array(z.string()),
    }),
  }),
});

export type Config = z.infer<typeof configSchema>;
