import { appEntry, config, isDev } from "@constants/values";

// entrypoints defaults to the real appEntry singleton; overridable only so
// tests/dev mode can point elsewhere without mutating real project source.
// Entry filenames are always content-hashed (dev included) — a route's
// script URL should reflect what's actually in it, not a fixed name reused
// across edits. splitting on (prod's multi-route build) additionally
// extracts code shared across entrypoints into its own chunk.
export async function buildClient(
  entrypoints: string[] = [appEntry],
  splitting = false,
): Promise<Bun.BuildArtifact[]> {
  const results = await Bun.build({
    entrypoints,
    minify: isDev ? false : config.build.minify,
    splitting,
    naming: { entry: "static/[name].[hash].js", chunk: "static/chunk-[hash].[ext]" },
  });

  if (!results.success) {
    const messages = results.logs.map((log) => log.message).join("\n");
    throw new Error(`Failed to build client:\n${messages}`);
  }

  return results.outputs;
}
