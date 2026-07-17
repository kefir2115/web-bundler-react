import fs from "fs";
import path from "path";
import type { ComponentType } from "react";
import { buildClient } from "@client/clientUtils";
import { appEntry, buildPath } from "@constants/values";
import { isDynamicRoute, type LayoutComponent } from "@components/Router";

interface EntryInfo {
  file: string;
  exportName: string;
  layoutFile?: string;
  layoutExportName?: string;
}

const entryCacheDir = path.resolve(process.cwd(), ".build-cache/entry");

export function slugFromRoute(routePath: string): string {
  if (routePath === "/") return "index";

  // ":", "?" and "*" (dynamic/optional/catch-all segments, e.g.
  // "/product/:id", "/posts/:year/:month?", "/docs/*rest") are stripped
  // rather than kept — all three are invalid in Windows filenames and this
  // slug becomes both a generated .tsx filename and a /static/<slug>.js URL
  // segment.
  const slug = routePath.replace(/^\//, "").replace(/\//g, "-").replace(/[:*?]/g, "");

  // A static route's slug is only ever ordinary path text joined with "-",
  // so it can never start with "$" unless someone deliberately names a
  // route "/$...". Prefixing every dynamic route's slug with "$" makes a
  // same-shaped collision (e.g. "/product/:id" and "/product-id" both
  // naively landing on "product-id") structurally impossible instead of
  // merely unlikely — no runtime check needed to catch it.
  return isDynamicRoute(routePath) ? `$${slug}` : slug;
}

// buildRouteScript (dev mode) calls resolveEntryPaths on every HTTP
// request, which used to mean re-globbing and re-transpiling every .tsx
// file under app-src/ per page load. Cached across calls; invalidated by
// its own fs.watch the first time it's built, so a page added/renamed on
// disk is picked up on the next request without a server restart. A build
// (buildRouteScripts, one resolveEntryPaths call total) pays the same
// one-time cost either way.
let exportMapCache: Map<string, string> | null = null;
let watchingAppDir = false;

function exportNameMap(appDir: string): Map<string, string> {
  // fs.watch, not the framework's own FileWatcher (@utils/watcher) — that
  // one only keeps a single subscriber (used by the HMR websocket) and only
  // starts once a browser tab actually connects, neither of which fits a
  // cache that needs to invalidate as soon as any request notices a stale
  // page — even before any HMR client has opened a socket. Started once,
  // for the process lifetime, the first time there's a cache to invalidate.
  if (!watchingAppDir) {
    watchingAppDir = true;
    fs.watch(appDir, { recursive: true }, () => {
      exportMapCache = null;
    });
  }

  if (exportMapCache) return exportMapCache;

  const candidateFiles = Array.from(
    new Bun.Glob("**/*.tsx").scanSync({ cwd: appDir, absolute: true }),
  ).filter((file) => file !== appEntry);

  const byExportName = new Map<string, string>();
  for (const file of candidateFiles) {
    const { exports } = new Bun.Transpiler({ loader: "tsx" }).scan(fs.readFileSync(file, "utf8"));
    for (const name of exports) {
      // Route/layout resolution below looks a component up by this name
      // alone (Component.name has no notion of which file it came from), so
      // two files exporting the same name is not a "last one wins" — it's
      // ambiguous which file a route actually meant. Failing loudly here, at
      // the first scan, points at both files directly instead of silently
      // picking whichever the glob happened to visit last and leaving a
      // route mysteriously wired to the wrong component.
      const existing = byExportName.get(name);
      if (existing && existing !== file) {
        throw new Error(
          `Both "${existing}" and "${file}" export a component named "${name}" — route/layout resolution ` +
            `looks components up by their function name alone, so this name has to be unique across ${appDir}. ` +
            `Rename one of them.`,
        );
      }
      byExportName.set(name, file);
    }
  }

  exportMapCache = byExportName;
  return byExportName;
}

// Finds each route's page file (and, if declared, its layout's file) with
// zero annotation anywhere: component.name is already there for free on any
// named-export function component, and Bun.Transpiler reads each candidate
// file's own export names straight off disk. Scanned recursively from
// wherever config.main (appEntry) already lives — whatever layout a project
// uses under there, no "pages/" folder required, no new config setting:
// config.main already says where the app lives. Resolving the layout's file
// the same way as the page's is what lets generateEntryFiles below compose
// them identically to how server.tsx composes them for SSR — same
// mechanism, just applied to one more component per route.
function resolveEntryPaths(
  routes: Record<string, ComponentType>,
  layouts: Record<string, LayoutComponent> = {},
): Record<string, EntryInfo> {
  const appDir = path.dirname(appEntry);
  const byExportName = exportNameMap(appDir);

  const requireNamed = (Component: ComponentType, role: string, routePath: string) => {
    // Anonymous components (`export default () => ...`, an un-named
    // React.memo/forwardRef wrapper, a component built by a factory
    // function) have Component.name === "" — resolution below has nothing
    // to look up in that case. Catching it here gives a direct "name your
    // component" error instead of the misleading `No file ... exports a
    // component named ""` that byExportName.get("") would otherwise produce
    // (some export in the app dir may coincidentally be named "" too, e.g.
    // via `export const [x] = [...]`, making that failure mode even more
    // confusing).
    if (!Component.name) {
      throw new Error(
        `The ${role} for route "${routePath}" is an anonymous component (no function/const name) — route ` +
          `resolution matches components to files by their function name, so give it one: ` +
          `\`export function MyComponent() { ... }\` or \`export const MyComponent = () => ...\`, not an inline ` +
          `anonymous arrow/function expression.`,
      );
    }
  };

  return Object.fromEntries(
    Object.entries(routes).map(([routePath, Component]) => {
      requireNamed(Component, "component", routePath);
      const file = byExportName.get(Component.name);
      if (!file) {
        throw new Error(
          `No file under ${appDir} exports a component named "${Component.name}" for route "${routePath}"`,
        );
      }

      const Layout = layouts[routePath];
      if (!Layout) return [routePath, { file, exportName: Component.name }];

      requireNamed(Layout, "layout", routePath);
      const layoutFile = byExportName.get(Layout.name);
      if (!layoutFile) {
        throw new Error(
          `No file under ${appDir} exports a component named "${Layout.name}" for the layout of route "${routePath}"`,
        );
      }

      return [routePath, { file, exportName: Component.name, layoutFile, layoutExportName: Layout.name }];
    }),
  );
}

// One generated client entry per route (hydrates only that route's page,
// wrapped in its layout if it has one), written outside the app's own
// source tree so nothing there ever needs editing.
function generateEntryFiles(entries: Record<string, EntryInfo>): Record<string, string> {
  fs.mkdirSync(entryCacheDir, { recursive: true });

  return Object.fromEntries(
    Object.entries(entries).map(([routePath, { file, exportName, layoutFile, layoutExportName }]) => {
      const entryFile = path.join(entryCacheDir, `${slugFromRoute(routePath)}.tsx`);
      const importPath = path.relative(entryCacheDir, file).replace(/\\/g, "/");

      // JSON.stringify so a route pattern can never break out of the string
      // literal — routePath is developer-authored, not user input, but
      // this is free correctness.
      const bootstrapCalls = (pageExpr: string) =>
        `hydratePage(${pageExpr}, ${JSON.stringify(routePath)});\n` + `initClientNavigation();\n`;

      const content =
        layoutFile && layoutExportName
          ? `import { hydratePage } from "@client/mount";\n` +
            `import { initClientNavigation } from "@client/navigation";\n` +
            `import { ${exportName} as Page } from "${importPath}";\n` +
            `import { ${layoutExportName} as Layout } from "${path.relative(entryCacheDir, layoutFile).replace(/\\/g, "/")}";\n\n` +
            `function ComposedPage() {\n  return (\n    <Layout>\n      <Page />\n    </Layout>\n  );\n}\n\n` +
            bootstrapCalls("ComposedPage")
          : `import { hydratePage } from "@client/mount";\n` +
            `import { initClientNavigation } from "@client/navigation";\n` +
            `import { ${exportName} as Page } from "${importPath}";\n\n` +
            bootstrapCalls("Page");

      fs.writeFileSync(entryFile, content);

      return [routePath, entryFile];
    }),
  );
}

// Builds every route's JS in one splitting Bun.build call (code shared
// across routes lands in its own chunk instead of duplicated per route),
// writes every output file, and returns route path -> its own entry script.
export async function buildRouteScripts(
  routes: Record<string, ComponentType>,
  layouts: Record<string, LayoutComponent> = {},
): Promise<Record<string, string>> {
  const entries = resolveEntryPaths(routes, layouts);
  const generated = generateEntryFiles(entries);
  const slugToRoute = new Map(Object.keys(generated).map((routePath) => [slugFromRoute(routePath), routePath]));

  const outputs = await buildClient(Object.values(generated), true);
  const scriptByRoute: Record<string, string> = {};

  for (const artifact of outputs) {
    // Bun.build's artifact.path comes back "./static/..." — strip the "./"
    // so it's a clean relative path for both the filesystem write and the
    // eventual <script src>.
    const outputPath = artifact.path.replace(/^\.\//, "");
    fs.writeFileSync(path.resolve(buildPath, outputPath), await artifact.text());

    if (artifact.kind === "entry-point") {
      const slug = path.basename(outputPath).split(".")[0]!;
      const routePath = slugToRoute.get(slug);
      if (routePath) scriptByRoute[routePath] = outputPath;
    }
  }

  return scriptByRoute;
}

// Dev-mode counterpart: builds just the one requested route's JS, in
// memory, no disk write, no splitting (nothing else to share a chunk with
// in a single-entry build) — same page-isolation as prod, but cheap enough
// to redo on every request the way the old single-bundle dev route did.
export async function buildRouteScript(
  routes: Record<string, ComponentType>,
  routePath: string,
  layouts: Record<string, LayoutComponent> = {},
): Promise<Bun.BuildArtifact> {
  const info = resolveEntryPaths(routes, layouts)[routePath];
  if (!info) throw new Error(`Unknown route "${routePath}"`);

  const generated = generateEntryFiles({ [routePath]: info });
  const [artifact] = await buildClient(Object.values(generated), false);
  return artifact!;
}
