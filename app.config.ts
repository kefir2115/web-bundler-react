import type { Config } from "@constants/interfaces";

export default {
  main: "./app-src/app.tsx",
  build: {
    outDir: "./dist",
    assetsDir: "./app-src/assets",
  },
  dev: {
    server: {
      host: "127.0.0.1",
      port: 3000,
    },
  },
  scss: {
    include: ["app-src"],
  },
} as Config;
