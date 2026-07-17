# react-ssr

A small Bun + React 19 SSR framework: file-free routing via a declarative
`<Router>`/`<Route>` tree, streaming SSR with client hydration, a
`<Head>`/Portal system for per-page `<title>`/`<meta>`, SCSS bundling, HMR
with React state preservation across reloads, and a zod-validated config.
Built on Bun's HTML-import bundler and [Hono](https://hono.dev) — no
Express, Webpack, or Vite.

## Install

```bash
bun install
```

## Run

```bash
bun run dev   # start the server
bun run hot   # start with hot reload (HMR)
bun run build # produce a static build in ./dist
```

## Project structure

```
app.config.ts          # your app's config (see "Configuration" below)
app-src/                # your application code — lives outside src/
  app.tsx               # entry point: default-exports the <Router> tree
  pages/                # page components
  assets/                # static assets (copied into the build)
src/                    # the framework itself
  index.tsx             # boots the server, or runs the static build
  server.tsx             # Hono server: SSR routes, HMR websocket, static assets
  build.tsx               # static-site build (writes dist/*.html)
  components/
    Router.tsx            # <Router>/<Route>, collectRoutes()
    Head.tsx              # <Head> — per-page <title>/<meta>/<link>
    providers/ElementProvider.tsx  # Head/Portal machinery
  client/
    mount.tsx              # client-side hydration entry
    clientUtils.ts          # bundles app-src/app.tsx via Bun.build()
    scss.ts                 # SCSS bundling (server + client)
  constants/
    interfaces.ts            # zod config schema
    values.ts                 # loaded config, computed paths
  utils/
    config-loader.ts          # resolves + validates app.config.ts
    watcher.ts                  # dev file watcher (triggers HMR)
    webSocket.ts                  # HMR websocket handlers
tests/                  # mirrors src/ and app-src/ — see "Testing" below
```

## Routing

Routes are declared once, in `app-src/app.tsx`, and used identically on the
server (SSR) and client (hydration + route matching):

```tsx
import { Router, Route } from "@components/Router";
import { mountRouter } from "@client/mount";
import { Home } from "./pages/Home";
import { About } from "./pages/About";

const router = (
  <Router>
    <Route path="/" component={Home} />
    <Route path="/about" component={About} />
  </Router>
);

mountRouter(router);
export default router;
```

`<Router>`/`<Route>` never actually render — they're a declarative tree the
framework walks (`collectRoutes()`) to build a `path -> component` table.
This is phase-1 routing: full-page-reload navigation (plain `<a href>`, no
client-side transitions), no nested routes yet.

### Dynamic segments

A path segment prefixed with `:` matches any single segment and is exposed
to the page via `useParams()`:

```tsx
import { Route } from "@components/Router";
import { useParams } from "@components/providers/RouteParamsProvider";

<Route path="/product/:id" component={Product} />;

function Product() {
  const { id } = useParams<{ id: string }>();
  return <span>Viewing product #{id}</span>;
}
```

`useParams()` returns the same value on the server (read from Hono's
`c.req.param()`) and after hydration (re-derived from
`window.location.pathname` against the route's own pattern) — no hydration
mismatch. See `app-src/pages/Product.tsx` for a working example, routed at
`/product/:id`.

Dynamic routes only work when served by `server.tsx` (`bun run dev`/`hot`,
or a deployed server) — `bun run build`'s static export renders one HTML
file per route, and a dynamic route has no single param value to prerender.
`bun run build` skips them with a console warning; only static routes make
it into `dist/`.

## Per-page `<head>` content

```tsx
import { Head } from "@components/Head";

export function About() {
  return (
    <div>
      <Head>
        <title>About</title>
      </Head>
      ...
    </div>
  );
}
```

`<Head>` content is collected during SSR and spliced into the real
`<head>`, then handed off to a client-side portal on hydration — no
flash/duplicate tags.

## Configuration

`app.config.ts` (at your project root) is validated against a zod schema
(`src/constants/interfaces.ts`) and deep-merged over framework defaults —
you only need to specify what you're overriding:

```ts
import type { Config } from "@constants/interfaces";

export default {
  main: "./app-src/app.tsx",
  build: {
    outDir: "./dist",
    assetsDir: "./app-src/assets",
  },
  dev: {
    server: { host: "127.0.0.1", port: 3000 },
  },
  scss: {
    include: ["app-src"],
  },
} as Config;
```

Other available keys (all optional, all have defaults): `build.minify`,
`build.staticFiles`, `build.compression`, `build.caching`, `scss.exclude`,
`dev.hmr.enabled`, `dev.hmr.debounceMs`, `dev.watcher.ignore`. A missing
`app.config.ts` falls back to framework defaults rather than crashing; an
invalid one throws a clear per-field error at boot.

`app.config.ts` is resolved relative to `process.cwd()`, not to this
package's own location — this framework is meant to be usable as a
dependency, so config resolution has to work correctly however deep it
ends up inside a consumer's `node_modules`.

## SCSS

`.scss` files anywhere under `scss.include` are bundled (string
concatenation, so `@use`/`@forward` module syntax isn't supported — use
plain global variables/mixins) and served at `/static/styles.css`, both in
dev (recompiled on change, pushed over the HMR websocket) and in the
static build.

## Production build

`bun run build` renders every route to a static `.html` file in `dist/`
(flat filenames — `about.html`, not `about/index.html`) plus the bundled
JS/CSS and copied assets. `build.compression` and `build.caching`
(gzip + ETag/`Cache-Control: no-cache` on `/static/*` and `/`) and
`build.minify` (HTML minification, static build only) are on by default.

## Testing

```bash
bun run test
```

Test files live under `tests/`, mirroring `src/`/`app-src/`'s structure,
and import the framework via the same `@`-prefixed path aliases the
source code uses (`@server`, `@utils/watcher`, etc.) rather than relative
paths.

This is actually **two separate `bun test` invocations** under one script:
DOM-dependent tests (hydration, click handlers — named `*.client.test.tsx`)
register a real DOM once via `happy-dom` and run together; every other
test file assumes `typeof document === "undefined"` to exercise genuine
server-render code paths, and a leaked DOM would silently break that. See
`CLAUDE.md`'s "Running tests" section for the full reasoning (`--isolate`
turned out to be incompatible with this repo's config setup, so this
two-invocation split was the fix instead).

## Linting

```bash
bun run lint
```

ESLint (flat config, `eslint.config.js`) includes
`eslint-plugin-react-hooks`'s `react-hooks/purity` rule, which catches
non-deterministic render output (`Date.now()`, `Math.random()`, stray
`document`/`window` reads outside `useEffect`) — the most common cause of
SSR/hydration mismatches. See `CLAUDE.md`'s "SSR / hydration" section.

---

This project was created using `bun init` in bun v1.3.14.
[Bun](https://bun.com) is a fast all-in-one JavaScript runtime.
