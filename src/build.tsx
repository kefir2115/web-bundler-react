import { buildClient } from "@client/clientUtils";
import { ScssBundler } from "@client/scss";
import { renderToString } from "react-dom/server";
import fs from "fs";
import { HtmlTemplate } from "@pages/html/HtmlTemplate";
import path from "path";
import chalk from "chalk";
import type { ComponentType } from "react";
import { buildPath, config } from "@constants/values";

interface Item {
  name: string;
  file: string;
  build: () => Promise<string>;
  modifier?: (content: string) => string;
}

// Flat filenames (about.html, not about/index.html) keep every page at the
// same output depth as dist root — modifierHtml's relative-path rewriting
// below assumes that fixed depth for staticFiles mode.
export function routeToFile(routePath: string): string {
  return routePath === "/" ? "index.html" : `${routePath.replace(/^\//, "")}.html`;
}

function buildHTML(Page: ComponentType): () => Promise<string> {
  return async () => renderToString(<HtmlTemplate page={<Page />} />);
}

export function minifyHtml(content: string): string {
  return content
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/>\s+</g, "><")
    .trim();
}

export function modifierHtml(content: string): string {
  // staticFiles: true  -> opened via file://, needs paths relative to index.html
  // staticFiles: false -> served from a root, needs root-absolute paths
  const withPaths = config.build.staticFiles
    ? content.replace(/((?:src|href)=")\/(?!\/)/g, "$1")
    : content;

  return config.build.minify ? minifyHtml(withPaths) : withPaths;
}

async function buildCSS(): Promise<string> {
  return await new Promise((resolve) => {
    const scss = new ScssBundler();
    resolve(scss.getCSSBundle());
  });
}

async function buildTsx(): Promise<string> {
  return await buildClient();
}

function prepareDistLocation(items: Item[]) {
  console.log(
    chalk.bold(chalk.white("[Build]")),
    chalk.gray("Preparing build location..."),
  );
  for (const item of items) {
    const filePath = `${buildPath}/${item.file}`;
    const dirname = path.dirname(filePath);

    if (!fs.existsSync(dirname)) {
      fs.mkdirSync(dirname, { recursive: true });
    }
  }
}

function copyAssets() {
  console.log(
    chalk.bold(chalk.white("[Build]")),
    chalk.gray("Copying assets..."),
  );

  fs.cpSync(config.build.assetsDir, config.build.outDir, { recursive: true });
}

export async function build(routes: Record<string, ComponentType>) {
  const items: Item[] = [
    ...Object.entries(routes).map(([routePath, Page]) => ({
      name: chalk.hex("#E34C26")(`HTML ${routePath}`),
      build: buildHTML(Page),
      file: routeToFile(routePath),
      modifier: modifierHtml,
    })),
    {
      name: chalk.hex("#235997")("CSS"),
      build: buildCSS,
      file: "static/styles.css",
    },
    {
      name: chalk.hex("#F7DF1E")("JS"),
      build: buildTsx,
      file: "static/script.js",
    },
  ];

  const totalStart = Date.now();
  prepareDistLocation(items);

  copyAssets();

  for (const item of items) {
    const start = Date.now();

    let content = await item.build();

    if (item.modifier) {
      content = item.modifier(content);
    }

    fs.writeFileSync(path.resolve(buildPath, item.file), content);

    const time = Date.now() - start;
    console.log(chalk.italic(`${item.name} bundled in ${time}ms`));
  }

  const totalTime = Date.now() - totalStart;
  console.log(
    chalk.italic(
      `${chalk.bold("[Build]")} ${chalk.gray("Total build time:")} ${chalk.white(totalTime + "ms")}`,
    ),
  );

  process.exit(0);
}
