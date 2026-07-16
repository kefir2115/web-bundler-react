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
