import path from "path";
import { configSchema, type Config } from "@constants/interfaces";
import { deepMerge } from "./objects";

const defaultConfig: Config = {
  main: "./src/app.tsx",
  build: {
    outDir: "./dist",
    assetsDir: "./public",
    staticFiles: true,
    minify: true,
    compression: true,
    caching: true,
    publicPath: "",
  },
  dev: {
    hmr: {
      enabled: true,
      debounceMs: 0,
    },
    watcher: {
      // .build-cache is where routeEntries.ts writes generated per-route
      // entry files, including on every dev request — without this, that
      // write itself triggers an HMR reload, which makes another request,
      // which writes again: an infinite reload loop.
      ignore: ["node_modules", ".git", ".build-cache"],
    },
    server: {
      host: "localhost",
      port: 3000,
    },
  },
  scss: {
    exclude: ["node_modules"],
    include: ["src"],
  },
};

// Resolved from the running process's cwd, not this file's location — as a
// published package, this file lives inside a consumer's node_modules at an
// unpredictable depth, so a relative import can't reliably reach their
// project root. process.cwd() always points there instead.
const CONFIG_PATH = path.resolve(process.cwd(), "app.config.ts");

// configPath defaults to the real CONFIG_PATH; overridable only so tests can
// point at an isolated temp file instead of fighting Bun's per-path dynamic
// import cache (re-importing the same path after editing it on disk returns
// the stale cached module).
export async function loadConfig(configPath: string = CONFIG_PATH): Promise<Config> {
  const userConfig = await loadUserConfig(configPath);
  // deepMerge overwrites keys verbatim regardless of type, so any type error
  // in userConfig survives into the merge — validating once here, after the
  // merge, catches wrong types/shapes from app.config.ts as well as (in
  // principle) a broken defaultConfig, with no separate partial-schema pass.
  const merged = deepMerge(defaultConfig, userConfig);

  const result = configSchema.safeParse(merged);
  if (!result.success) {
    throw new Error(
      `Invalid config (defaults merged with ${configPath}):\n${result.error.issues
        .map((issue: (typeof result.error.issues)[number]) => `  - ${issue.path.join(".")}: ${issue.message}`)
        .join("\n")}`,
    );
  }

  return result.data;
}

async function loadUserConfig(configPath: string): Promise<Partial<Config>> {
  try {
    const module = (await import(configPath)) as { default?: unknown };
    return (module.default ?? {}) as Partial<Config>;
  } catch (error) {
    // Bun's module-not-found rejection is a ResolveMessage, not an Error
    // instance, so `instanceof Error` doesn't work here.
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "ERR_MODULE_NOT_FOUND"
    ) {
      return {};
    }
    throw error;
  }
}
