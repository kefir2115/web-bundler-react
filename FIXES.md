# Known gaps / potential fixes

Everything I've noticed while working in this codebase, honest assessment,
roughly ordered by priority within each section. Not all of these are worth
doing for a hobby project — flagged inline where something is a "real bug"
vs. a "nice to have."

## Correctness / real bugs

- **Route match precedence is implicit and undocumented in practice.**
  `matchRoute` ([src/components/Router.tsx](src/components/Router.tsx))
  walks routes in object-key (declaration) order and returns the first
  match. A static route and a dynamic one that could both match the same
  URL (`/product/new` vs. `/product/:id`) resolve by whichever was declared
  first, silently. Fine today with 3 routes; will bite the moment someone
  adds a colliding pair and can't figure out why the wrong page rendered.
  Fix: sort static routes before dynamic ones at match time, or detect and
  throw on ambiguous pairs the way `createServer` already throws on slug
  collisions.

- **Dynamic-route slug collisions aren't checked at build time.**
  `server.tsx`'s dev mode throws if two routes map to the same script slug
  (`slugFromRoute`), but `src/build/index.tsx`'s static build path never
  runs that check. `/product/:id` and `/product-id` both slug to
  `product-id` and would silently overwrite each other's output file during
  `bun run build`. Small fix: reuse the same collision check in `build()`.

- **`resolveEntryPaths` re-scans the entire `app-src/` tree on every dev
  request.** `buildRouteScript` (dev mode, called per HTTP request) calls
  `resolveEntryPaths`, which globs every `.tsx` file under `app-src/` and
  re-transpiles each one with `Bun.Transpiler().scan()` just to rebuild the
  export-name map — every single page load, even for a site with dozens of
  pages. Fine at 3 files; measurable at 50+. Fix: cache the map, invalidate
  it via the existing `FileWatcher`.

## Dead code / cleanup

- **`mountRouter` in [src/client/mount.tsx](src/client/mount.tsx) appears
  to be dead in the real request path.** Since per-route chunking landed,
  the browser only ever loads generated per-route entry files that call
  `hydratePage` directly — `app.tsx`'s own `mountRouter(router)` call runs
  exclusively on the server (`typeof document === "undefined"` guard makes
  it a no-op there) because `app.tsx` itself is never sent to the client
  anymore. Worth either deleting it (per this repo's own stated convention
  of removing dead code instead of leaving backwards-compat shims) or
  documenting why it's intentionally kept as a public API for consumers who
  don't want per-route chunking.

- **No `.gitignore` entry issue, but `.build-cache/` output was
  present/stale in the working tree at various points this session** (from
  manual `bun run build` runs) — already gitignored, just flagging that
  it's easy to leave build artifacts lying around locally; not a repo
  problem, just a "remember to `rm -rf dist .build-cache` before
  committing" habit.

## Missing routing features

- **No catch-all/wildcard segments** (`/docs/*rest`) — every dynamic
  segment matches exactly one path component; there's no way to build a
  catch-all or a custom 404 page today (unmatched routes fall through to
  `serveStatic`'s own 404).
- **No optional segments or multiple params per segment.**
- **No nested routes / layouts** — every page is a flat, standalone
  component; shared chrome (nav, footer) has to be manually imported into
  each page rather than composed via route nesting.
- **No client-side navigation** — every `<a href>` is a full page reload by
  design (documented, phase-1 scope), so there's no `<Link>` component or
  history-based transition, and `useParams()` only ever changes value
  across a full reload, never in place.
- **No query-string param hook** (`useSearchParams`-equivalent) — only path
  segments are exposed via `useParams()`.

## Testing gaps

- `src/components/providers/ElementProvider.tsx` sits at 66-83% function/line
  coverage across the two test-runner invocations (the two runs don't fully
  overlap, per this repo's own documented coverage-reporting caveat) — worth
  a pass to confirm the uncovered lines (`75-77`, `123-129` in one run) are
  genuinely dead/defensive rather than untested real paths.
- No test currently asserts what happens when a static and dynamic route
  actually collide (see "Route match precedence" above) — there's no
  regression test pinning today's "declaration order wins" behavior, so a
  future change could silently alter it either direction.
- No test for the dev-mode slug-collision throw with a dynamic route
  specifically (only static-vs-static is covered in `server.test.tsx`).

## Tooling / project hygiene

- **No CI** (`.github/workflows` doesn't exist) — lint/typecheck/test only
  run when someone remembers to run them locally.
- **No `typecheck` script in `package.json`** — `bunx tsc --noEmit` works
  but isn't wired into `bun run`, so it's easy to skip.
- **No LICENSE file** — matters even for a hobby project the moment anyone
  else looks at the repo and wonders if they can use it.
- **No Prettier/formatting config** — ESLint's flat config doesn't enforce
  formatting, so style consistency depends entirely on the author's editor
  settings.
- **README doesn't document `DEV`/`BUILD` env vars explicitly** — they're
  used throughout (`process.env.DEV`, `process.env.BUILD`) and referenced
  implicitly via the `hot`/`dev`/`build` scripts, but never spelled out as
  "these are the env vars that control mode" for someone reading the config
  section cold.

## Not fixing (explicitly out of scope for a hobby project)

- Production-grade SCSS (`@use`/`@forward`) — string-concat bundling is a
  known, documented, deliberate limitation.
- Security headers / rate limiting — not meaningful for a dev-focused
  hobby framework without a real deployment story.
- Asset optimization/hashing beyond what Bun's bundler already does for JS.
