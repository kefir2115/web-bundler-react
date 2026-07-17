import fs from "fs";
import path from "path";
import type { ComponentType } from "react";
import { buildClient } from "@client/clientUtils";
import { appEntry, buildPath } from "@constants/values";

interface EntryInfo {
  file: string;
  exportName: string;
}

const entryCacheDir = path.resolve(process.cwd(), ".build-cache/entry");

export function slugFromRoute(routePath: string): string {
  // ":" (dynamic segments, e.g. "/product/:id") is stripped rather than
  // kept — it's invalid in Windows filenames and this slug becomes both a
  // generated .tsx filename and a /static/<slug>.js URL segment.
  return routePath === "/" ? "index" : routePath.replace(/^\//, "").replace(/\//g, "-").replace(/:/g, "");
}

// Finds each route's page file with zero annotation anywhere: component.name
// is already there for free on any named-export function component, and
// Bun.Transpiler reads each candidate file's own export names straight off
// disk. Scanned recursively from wherever config.main (appEntry) already
// lives — whatever layout a project uses under there, no "pages/" folder
// required, no new config setting: config.main already says where the app
// lives.
function resolveEntryPaths(routes: Record<string, ComponentType>): Record<string, EntryInfo> {
  const appDir = path.dirname(appEntry);
  const candidateFiles = Array.from(
    new Bun.Glob("**/*.tsx").scanSync({ cwd: appDir, absolute: true }),
  ).filter((file) => file !== appEntry);

  const byExportName = new Map<string, string>();
  for (const file of candidateFiles) {
    const { exports } = new Bun.Transpiler({ loader: "tsx" }).scan(fs.readFileSync(file, "utf8"));
    for (const name of exports) byExportName.set(name, file);
  }

  return Object.fromEntries(
    Object.entries(routes).map(([routePath, Component]) => {
      const file = byExportName.get(Component.name);
      if (!file) {
        throw new Error(
          `No file under ${appDir} exports a component named "${Component.name}" for route "${routePath}"`,
        );
      }
      return [routePath, { file, exportName: Component.name }];
    }),
  );
}

// One generated client entry per route (hydrates only that route's page),
// written outside the app's own source tree so nothing there ever needs
// editing.
function generateEntryFiles(entries: Record<string, EntryInfo>): Record<string, string> {
  fs.mkdirSync(entryCacheDir, { recursive: true });

  return Object.fromEntries(
    Object.entries(entries).map(([routePath, { file, exportName }]) => {
      const entryFile = path.join(entryCacheDir, `${slugFromRoute(routePath)}.tsx`);
      const importPath = path.relative(entryCacheDir, file).replace(/\\/g, "/");

      fs.writeFileSync(
        entryFile,
        `import { hydratePage } from "@client/mount";\n` +
          `import { ${exportName} as Page } from "${importPath}";\n\n` +
          // JSON.stringify so a route pattern can never break out of the
          // string literal — routePath is developer-authored, not user
          // input, but this is free correctness.
          `hydratePage(Page, ${JSON.stringify(routePath)});\n`,
      );

      return [routePath, entryFile];
    }),
  );
}

// Builds every route's JS in one splitting Bun.build call (code shared
// across routes lands in its own chunk instead of duplicated per route),
// writes every output file, and returns route path -> its own entry script.
export async function buildRouteScripts(routes: Record<string, ComponentType>): Promise<Record<string, string>> {
  const entries = resolveEntryPaths(routes);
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
): Promise<Bun.BuildArtifact> {
  const info = resolveEntryPaths(routes)[routePath];
  if (!info) throw new Error(`Unknown route "${routePath}"`);

  const generated = generateEntryFiles({ [routePath]: info });
  const [artifact] = await buildClient(Object.values(generated), false);
  return artifact!;
}
