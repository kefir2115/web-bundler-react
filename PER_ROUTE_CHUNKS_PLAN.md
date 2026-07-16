# Plan: Per-route JS chunks

## Goal

Replace the single `static/script.js` (containing every page's component code)
with one JS bundle per route, plus a shared `chunk-<hash>.js` for code common
to multiple routes, so a visitor to `/about` doesn't download `Home`'s code
and vice versa.

## Current architecture (why this needs several coordinated changes)

Three things are coupled around a single shared entrypoint today:

- `app-src/app.tsx` is **both** the route table source (`<Router>`/`<Route>`
  tree walked by `collectRoutes`) **and** the sole `Bun.build` entrypoint
  ([src/client/clientUtils.ts:8](src/client/clientUtils.ts#L8)).
- `mount.tsx` hydrates by loading the *entire* route table into the bundle
  and matching `window.location.pathname` at runtime
  ([src/client/mount.tsx:8-9](src/client/mount.tsx#L8-L9)) — so every page's
  component code ships to every route today by design.
- `HtmlTemplate` hardcodes one `<script src="/static/script.js">` for every
  route ([src/pages/html/HtmlTemplate.tsx:42](src/pages/html/HtmlTemplate.tsx#L42)),
  with no per-route data channel to vary it.

`Bun.build` itself already supports what we need: `entrypoints: string[]`
(one output per entry) plus `splitting: true` + `naming.chunk`, which
extracts code shared across entrypoints into separate `chunk-<hash>.js`
files, distinguishable via `outputs[].kind` (`"entry-point" | "chunk"`).

## Design decision: explicit per-route entry file

`Route` currently carries a live component reference
(`component: ComponentType`), not a file path
([src/components/Router.tsx:16](src/components/Router.tsx#L16)) — `Bun.build`
needs real file paths as entrypoints, so we can't hand it the in-memory
reference directly.

Two ways to get a path:
1. **Convention-guess** from `component.name` (`app-src/pages/${name}.tsx`).
   Rejected: fragile — breaks silently on anonymous/default-exported
   components, name collisions across folders, or any future page not
   living directly under `app-src/pages/`.
2. **Explicit `entry` prop on `Route`.** One extra string per route,
   always correct, no magic.

Going with (2).

## Step-by-step changes

### 1. `src/components/Router.tsx`
- Extend `Route`'s props: `{ path: string; component: ComponentType; entry: string }`.
- Extend `collectRoutes` to also return (or a sibling `collectEntries`
  function to return) a `Record<string, string>` mapping route path → entry
  file path, alongside the existing path → component map. Keep the existing
  return shape for backward compat if convenient, or return
  `{ routes, entries }` and update the two call sites (`src/index.tsx`,
  and `build.tsx`/`server.tsx` signatures) accordingly.

### 2. `app-src/app.tsx`
- Add `entry="./app-src/pages/Home.tsx"` / `entry="./app-src/pages/About.tsx"`
  to each `<Route>`.
- No other change — this file remains the SSR/route-table source; it does
  **not** need to stop being a valid `Bun.build` entrypoint itself (dev mode
  can still fall back to it, see step 6).

### 3. New per-route client entry generation
`Bun.build` needs one real entrypoint file per route that imports *only*
that route's page and mounts it — not the shared `app-src/app.tsx` (which
pulls in every page).

Add a small codegen step (e.g. `src/client/generateEntries.ts`) that, given
the `entries: Record<string, string>` map from step 1, writes one synthetic
file per route into a scratch dir (e.g. `.build-cache/entry/<slug>.tsx`,
gitignored), each containing:

```tsx
import { hydratePage } from "@client/mount";
import Page from "<resolved absolute path to the page module>";

hydratePage(Page);
```

Reuse `routeToFile`'s slug logic (or a close variant) from
[src/build.tsx:22](src/build.tsx#L22) for the filenames so route `/about` →
`.build-cache/entry/about.tsx`, `/` → `.build-cache/entry/index.tsx`.

This keeps `Bun.build`'s entrypoints as real files on disk (required by the
API) without hand-maintaining a physical entry file per page in the repo.

### 4. `src/client/mount.tsx`
- Add a new export, `hydratePage(Page: ComponentType)`, that skips the
  `collectRoutes`/`pathname` lookup entirely and just hydrates the given
  component — each generated entry file already knows its own page.
- Keep the existing `mountRouter` export for now (dev-mode fallback, step 6)
  but it becomes dead code once dev mode is migrated too; remove it in a
  follow-up once nothing references it.

### 5. `src/client/clientUtils.ts`
- Change `buildClient` to accept multiple entrypoints and return the full
  `BuildOutput`, not just `outputs[0]!.text()`:

```ts
export async function buildClient(entrypoints: string[]): Promise<Bun.BuildArtifact[]> {
  const results = await Bun.build({
    entrypoints,
    minify: isDev ? false : config.build.minify,
    splitting: true,
    naming: {
      entry: "static/[name].[hash].js",
      chunk: "static/chunk-[hash].[ext]",
    },
  });

  if (!results.success) {
    const messages = results.logs.map((log) => log.message).join("\n");
    throw new Error(`Failed to build client:\n${messages}`);
  }

  return results.outputs;
}
```

- Hashing the entry filenames too (not just chunks) matters once there's
  more than one JS file per page load: browsers need a cache-busted name to
  invalidate correctly, since [server.tsx:19-22](src/server.tsx#L19-L22)'s
  comment already flags that today's fixed `script.js` name relies on
  `no-cache` + ETag instead of long-lived caching. With per-route hashed
  filenames we can *finally* set a long `max-age` — worth doing in this
  pass since the etag/no-cache path was explicitly a workaround for the
  fixed-filename limitation.

### 6. `src/build.tsx`
- Replace the single `JS` item (lines 94-98) with logic that:
  1. Builds `entries` (step 1) and generates the per-route entry files (step 3).
  2. Calls `buildClient(Object.values(generatedEntryPaths))` once (multi-entry
     + splitting in one `Bun.build` call, so shared-chunk extraction works
     across all routes).
  3. Writes each returned artifact to `${buildPath}/${artifact.path}` (or
     wherever `naming` placed it), keyed by `artifact.kind` to tell
     entry vs. chunk apart, both written the same way.
  4. Builds a `route path → script filename(s)` map to pass into `buildHTML`.
- Update `buildHTML` (lines 25-27) to accept that per-route script filename
  (and any chunk it depends on — Bun's output metadata includes each
  entry's imports, so this is derivable, not guessed) and pass it through
  to `HtmlTemplate`.

### 7. `src/pages/html/HtmlTemplate.tsx`
- Replace the hardcoded `<script src="/static/script.js" defer>` with a
  `scripts: string[]` prop (the route's own entry file + whatever shared
  chunk(s) it needs), rendered as multiple `<script defer src=...>` tags.
- `modifierHtml`'s relative-path rewriting for `staticFiles` mode
  ([src/build.tsx:36-44](src/build.tsx#L36-L44)) already works generically
  on any `src=`/`href=` attribute, so multiple script tags need no change
  there.

### 8. `src/server.tsx` (dev mode)
Dev mode currently rebuilds the single bundle **on every request** to
`/static/script.js` ([src/server.tsx:37-43](src/server.tsx#L37-L43)). Options,
in increasing effort:
- **Minimal**: leave dev mode on the single-bundle path (keep
  `mountRouter`/full route table for dev only), only split in production
  builds. Simplest, but dev and prod then hydrate via two different code
  paths — some risk of dev-only or prod-only bugs.
- **Full parity** (recommended if time allows): mirror the per-route
  generated-entry approach here too — add one `app.get("/static/:slug.js")`
  route that regenerates and rebuilds just that route's entry on request,
  keyed by the same `entries` map. More consistent, slightly more work.

Decide which based on how much the team values dev/prod parity vs. shipping
the prod win first.

## Testing / verification

- Add coverage for `Router.tsx`'s extended `collectRoutes`/entries mapping.
- Add coverage for the new `generateEntries` codegen (correct file paths,
  correct slug collisions handling — e.g. two routes both named `/foo/bar`
  and `/foo-bar` must not collide on the same generated filename).
- Add coverage for `hydratePage` in `mount.tsx` (new `*.client.test.tsx`
  file per the repo's DOM-test convention, since hydration needs a real DOM).
- Build the app for real (`bun run build`) and confirm: each route's HTML
  references only its own entry + shared chunk, the JS files are disjoint
  aside from the shared chunk, and hydration works with no console errors
  for both `/` and `/about` (this is the CLAUDE.md-mandated
  render-must-match-hydration check, doubly important here since we're
  changing what code each page even loads).
- Check `staticFiles: true` mode specifically — confirm relative path
  rewriting still resolves correctly with multiple `<script>` tags per page.

## Open questions to settle before implementing

1. Dev-mode parity (step 8) — minimal fallback vs. full per-route dev
   rebuild.
2. Whether `.build-cache/` (or similar) for generated entry files should be
   gitignored scratch space cleaned up after build, or is acceptable to
   leave around between builds (regenerated + overwritten each time either
   way).
3. Whether to keep `mountRouter`/the old runtime-`pathname`-matching path
   around at all once `hydratePage` lands, or delete it outright — CLAUDE.md
   guidance in this repo favors deleting dead code rather than leaving
   backwards-compat shims.
