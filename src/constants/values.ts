import { loadConfig } from "@utils/config-loader";
import path from "path";

export const config = await loadConfig();

export const isDev = process.env.DEV === "true";
export const isBuild = process.env.BUILD === "true";

export const appEntry = path.resolve(process.cwd(), config.main);
export const buildPath = path.resolve(process.cwd(), config.build.outDir);
