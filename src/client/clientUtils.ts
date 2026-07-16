import { appEntry, config, isDev } from "@constants/values";

// entrypoint defaults to the real appEntry singleton; overridable only so
// tests can point at a deliberately-broken entry to exercise the failure
// path without mutating real project source.
export async function buildClient(entrypoint: string = appEntry): Promise<string> {
  const results = await Bun.build({
    entrypoints: [entrypoint],
    minify: isDev ? false : config.build.minify,
  });

  if (!results.success) {
    const messages = results.logs.map((log) => log.message).join("\n");
    throw new Error(`Failed to build client:\n${messages}`);
  }

  return await results.outputs[0]!.text();
}
