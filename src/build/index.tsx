import { ScssBundler } from "@client/scss";
import { renderToString } from "react-dom/server";
import fs from "fs";
import { HtmlTemplate } from "@pages/html/HtmlTemplate";
import path from "path";
import chalk from "chalk";
import type { ComponentType } from "react";
import { buildPath, config } from "@constants/values";
import { buildRouteScripts } from "./routeEntries";
import { isDynamicRoute, type LayoutComponent } from "@components/Router";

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

function buildHTML(Page: ComponentType, script: string, Layout?: LayoutComponent): () => Promise<string> {
  return async () => {
    const page = Layout ? (
      <Layout>
        <Page />
      </Layout>
    ) : (
      <Page />
    );
    return renderToString(<HtmlTemplate page={page} script={{ src: `/${script}`, module: true }} />);
  };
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

// A static build writes one HTML file per route, so a dynamic route (e.g.
// "/product/:id") or catch-all (e.g. "/docs/*rest") has no single param
// value/segment set to prerender — there's no server left afterward to
// resolve ":id" or "*rest" per-request. Those routes still work under
// `bun run dev`/a deployed server.tsx; they're just not part of the static
// dist/ output.
function splitStaticRoutes(routes: Record<string, ComponentType>) {
  const staticRoutes: Record<string, ComponentType> = {};
  const skipped: string[] = [];

  for (const [routePath, Page] of Object.entries(routes)) {
    if (isDynamicRoute(routePath)) skipped.push(routePath);
    else staticRoutes[routePath] = Page;
  }

  return { staticRoutes, skipped };
}

export async function build(
  routes: Record<string, ComponentType>,
  notFoundPath?: string,
  layouts: Record<string, LayoutComponent> = {},
) {
  const { staticRoutes, skipped } = splitStaticRoutes(routes);
  if (skipped.length) {
    console.log(
      chalk.yellow(`[Build] Skipping dynamic route(s) (no param values to prerender): ${skipped.join(", ")}`),
    );
  }

  const cssItem: Item = {
    name: chalk.hex("#235997")("CSS"),
    build: buildCSS,
    file: "static/styles.css",
  };

  const totalStart = Date.now();
  // static/ dir (needed by both CSS and the JS outputs below) + dist root
  // come from this one dirname, so JS doesn't need its own item entry here.
  prepareDistLocation([cssItem]);

  copyAssets();

  const jsStart = Date.now();
  const scriptByRoute = await buildRouteScripts(staticRoutes, layouts);
  console.log(
    chalk.italic(`${chalk.hex("#F7DF1E")("JS")} bundled in ${Date.now() - jsStart}ms`),
  );

  const items: Item[] = [
    ...Object.entries(staticRoutes).map(([routePath, Page]) => ({
      name: chalk.hex("#E34C26")(`HTML ${routePath}`),
      build: buildHTML(Page, scriptByRoute[routePath]!, layouts[routePath]),
      file: routeToFile(routePath),
      modifier: modifierHtml,
    })),
    cssItem,
  ];

  // Static hosts (GitHub Pages, Netlify, S3, ...) look specifically for
  // 404.html — write the notFound route's page there too, on top of its own
  // named file, so a static export gets a real 404 page for free. Skipped
  // if the route's own file already is 404.html, or if it was dropped above
  // for being dynamic (no fixed content to prerender at all).
  if (notFoundPath && staticRoutes[notFoundPath] && routeToFile(notFoundPath) !== "404.html") {
    items.push({
      name: chalk.hex("#E34C26")("HTML 404 (not found)"),
      build: buildHTML(staticRoutes[notFoundPath], scriptByRoute[notFoundPath]!, layouts[notFoundPath]),
      file: "404.html",
      modifier: modifierHtml,
    });
  }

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
