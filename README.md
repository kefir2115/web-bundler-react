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
  layouts/                # layout components (optional, see "Layouts" below)
  assets/                # static assets (copied into the build)
src/                    # the framework itself
  index.tsx             # boots the server, or runs the static build
  server.tsx             # Hono server: SSR routes, HMR websocket, static assets
  build.tsx               # static-site build (writes dist/*.html)
  components/
    Router.tsx            # <Router>/<Route>, collectRoutes(), route matching
    Head.tsx              # <Head> — per-page <title>/<meta>/<link>
    Link.tsx               # <Link> — client-side-navigation-enabled <a>
    ErrorBoundary.tsx      # <ErrorBoundary> — client-side error recovery
    providers/ElementProvider.tsx  # Head/Portal machinery
    providers/RouteParamsProvider.tsx  # useParams()
    providers/SearchParamsProvider.tsx  # useSearchParams()
  client/
    mount.tsx              # client-side hydration entry
    navigation.ts            # click interception, fetch + swap, popstate
    clientUtils.ts          # bundles app-src/app.tsx via Bun.build()
    scss.ts                 # SCSS bundling (server + client)
  constants/
    interfaces.ts            # zod config schema
    values.ts                 # loaded config, computed paths
  utils/
    config-loader.ts          # resolves + validates app.config.ts
    publicPath.ts               # build.publicPath URL prefixing
    watcher.ts                  # dev file watcher (triggers HMR)
    webSocket.ts                  # HMR websocket handlers
tests/                  # mirrors src/ and app-src/ — see "Testing" below
```

## Routing

Routes are declared once, in `app-src/app.tsx`, and used identically on the
server (SSR) and client (hydration + route matching):

```tsx
import { Router, Route } from "@components/Router";
import { Home } from "./pages/Home";
import { About } from "./pages/About";

const router = (
  <Router>
    <Route path="/" component={Home} />
    <Route path="/about" component={About} />
  </Router>
);

export default router;
```

`<Router>`/`<Route>` never actually render — they're a declarative tree the
framework walks (`collectRoutes()`) to build a `path -> component` table.
Plain `<a href>` still works everywhere (full page reload); use `<Link>`
(below) for a client-side transition instead.

### How a route's component maps to a file

There's no `pages/` naming convention to follow — a route's `component`
(and `layout`, if it has one) is matched to its real file on disk purely by
**export name**: `resolveEntryPaths` (`src/build/routeEntries.ts`) scans
every `.tsx` file under your app dir and looks up `Component.name` against
what each file exports. Two things that convention can't handle are caught
loudly, at build/dev-request time, rather than silently doing the wrong
thing or failing with a confusing lookup error:

- **Two files exporting the same name** — ambiguous, since the lookup has
  no other way to tell them apart. Throws immediately, naming both files:
  rename one.
- **An anonymous component** — `component={() => <div />}` inline, an
  unnamed `React.memo`/`forwardRef` wrap, anything with no
  `Component.name` — has nothing to look up. Throws telling you to give it
  a real name (`export function MyPage() { ... }` or
  `export const MyPage = () => ...`).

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

### Optional segments

A `:name` segment suffixed with `?` matches zero or one path segments —
absent from `useParams()` entirely (not an empty string) when not present
in the URL:

```tsx
<Route path="/posts/:year/:month?/:day?" component={Posts} />;

function Posts() {
  const { year, month, day } = useParams<{ year: string; month?: string; day?: string }>();
  // /posts/2024        -> year: "2024", month: undefined, day: undefined
  // /posts/2024/06     -> year: "2024", month: "06",       day: undefined
  // /posts/2024/06/15  -> year: "2024", month: "06",       day: "15"
}
```

Optional segments fill left to right and **must be trailing** — every
segment after the first optional one (required `:name`, a literal segment,
or a catch-all is fine) has to also be optional, or `collectRoutes` throws
at startup: `/a/:b?/c` is ambiguous (matching `/a/x`, is `x` bound to `b`,
with `c` implied, or literally `c`?), so it's rejected before the app ever
serves a request rather than matched inconsistently. See
`app-src/pages/Posts.tsx`, routed at `/posts/:year/:month?/:day?`.

### Catch-all segments

A trailing path segment prefixed with `*` matches one or more remaining
segments and binds them, joined back with `/`, under that name:

```tsx
<Route path="/docs/*rest" component={Docs} />;

function Docs() {
  const { rest } = useParams<{ rest: string }>();
  return <span>Docs page for "{rest}"</span>; // /docs/a/b/c -> rest === "a/b/c"
}
```

The catch-all segment must be last in the pattern and needs at least one
path segment of its own — `/docs` alone won't match `/docs/*rest` (declare
`/docs` as its own route if you want a landing page there too). Same rules
as dynamic segments apply: same value pre- and post-hydration, dev/deployed
server only, skipped (with a warning) by `bun run build`'s static export.
See `app-src/pages/Docs.tsx`, routed at `/docs/*rest`.

### 404 page

Mark one `<Route>` as the 404 page with the `notFound` prop:

```tsx
<Route path="/404" component={NotFound} notFound />
```

Its component renders with a real 404 status for any request that matches
no other route and no static asset. The route still works like any other
page too — visiting `/404` directly renders the same component with a
normal 200. It has to be a static route (no `:param`/`*catch-all`
segments), since it renders for arbitrary unmatched paths that were never
declared. Only one `Route` can be marked `notFound` — declaring a second one
throws at startup. `bun run build`'s static export also writes the page to
`404.html` (the filename most static hosts — GitHub Pages, Netlify, S3 —
look for automatically), in addition to its own named file if different.
See `app-src/pages/NotFound.tsx`, routed at `/404`.

### Query strings

`useSearchParams()` returns a real `URLSearchParams` for the current
request's query string — read-only, since this framework has no client-side
state to push a new one back into:

```tsx
import { useSearchParams } from "@components/providers/SearchParamsProvider";

function Home() {
  const searchParams = useSearchParams();
  const ref = searchParams.get("ref"); // /?ref=newsletter -> "newsletter"
}
```

Same value on the server (read off the request URL) and after hydration
(read from `window.location.search`) — no hydration mismatch. Repeated keys
work the same way the stdlib already handles them (`searchParams.getAll(...)`),
no reason to reinvent that as a custom type. See `app-src/pages/Home.tsx`'s
`?ref=` handling.

### Layouts

`<Route layout={...}>` wraps a page in shared chrome (nav, footer, ...)
without that page needing to import it itself:

```tsx
<Route path="/about" component={About} layout={SiteLayout} />
```

```tsx
// app-src/layouts/SiteLayout.tsx
export function SiteLayout({ children }: { children?: ReactNode }) {
  return (
    <div>
      <nav>...</nav>
      {children}
      <footer>...</footer>
    </div>
  );
}
```

Opt-in per route — `Home` in the example app has no layout, `About` and
`Docs` share `SiteLayout`. Under the hood, the layout is resolved and
composed the same way on both the server (SSR) and the client (the
generated per-route hydration entry imports and wraps it too) — a layout
lives in a real file just like a page does, found the same way (by export
name), so SSR and hydration output always match. See
`app-src/layouts/SiteLayout.tsx`.

### Client-side navigation

`<Link to="/about">` renders a plain, fully-working `<a href="/about">` —
zero-JS clients, right-click, open-in-new-tab all behave normally — and
additionally opts that link into a client-side transition once JS has
loaded: clicking it fetches the target route's real SSR HTML, swaps
`#root`'s content for it, and dynamically imports that route's own
hydration script, which re-runs `hydratePage` against the markup that was
just swapped in. Since that markup is genuine SSR output for the target
route, this is a real `hydrateRoot` (not a fresh client render), so there's
no separate client-routing code path to keep in sync with the server-rendered
one, and every per-route mechanism (params, search params, layouts,
content-hashed scripts) keeps working as-is. Browser back/forward
(`popstate`) is handled the same way. A plain `<a href>` elsewhere on the
page is untouched — client-side navigation is opt-in per link, not a global
behavior change.

If a target page fails to load (network error, unexpected response shape),
it falls back to a real `window.location` navigation rather than leaving the
page in a broken state.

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

## Error handling

`@components/ErrorBoundary` is a small, framework-provided React error
boundary (a class component — there's no hooks equivalent for this,
`getDerivedStateFromError`/`componentDidCatch` are class-only) so app code
never has to write its own:

```tsx
import { ErrorBoundary } from "@components/ErrorBoundary";

<ErrorBoundary
  fallback={(error) => <p role="alert">Something went wrong: {error.message}</p>}
  onError={(error) => console.error(error)}
>
  <PageThatMightThrow />
</ErrorBoundary>;
```

`fallback` can be a plain node or a function that receives the caught
`Error`. `onError` is for reporting (logging, error tracking) — the
fallback UI doesn't need to know about it. See
`app-src/layouts/SiteLayout.tsx` for a working example: it wraps just
`children` (the page), not the nav/footer chrome around it, so a page
crash doesn't take the whole layout down with it.

**Client-side only, currently.** A throw after hydration (a click handler,
an effect, a re-render) is caught normally. A throw *during SSR* is **not**
caught by any error boundary right now — confirmed directly: under Bun,
`react-dom/server` resolves to react-dom's own `"bun"` export condition
(`react-dom-server.bun.development.js`), and that build never invokes
`getDerivedStateFromError`/`componentDidCatch` while rendering — a
throwing descendant rejects the whole render regardless of a boundary
above it. That's a gap in Bun's bundled build, not this framework (the
standard Node/edge-light `react-dom/server` builds do support it). Until
Bun's build catches up, an SSR-time throw is instead handled one level up:
`server.tsx` wraps its own `renderToReadableStream` calls in a try/catch
and returns a real `500` instead of a half-rendered page or a raw stack
trace. `ErrorBoundary` can't prevent that 500, only soften what happens
after hydration.

## Streaming & Suspense

SSR streams via React's own `renderToReadableStream` (Fizz) — `Suspense`
boundaries inside a page work out of the box, no framework wiring needed:
content outside any `<Suspense>` streams as the initial response "shell",
and each boundary's real content streams in and replaces its fallback as
it resolves, same as any other `renderToReadableStream`/
`renderToPipeableStream` app. `server.tsx` awaits only the *shell* (not
`.allReady`), so a slow, suspended section doesn't block the rest of the
page from being sent.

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
`build.staticFiles`, `build.compression`, `build.caching`,
`build.publicPath`, `scss.exclude`, `dev.hmr.enabled`, `dev.hmr.debounceMs`,
`dev.watcher.ignore`. A missing `app.config.ts` falls back to framework
defaults rather than crashing; an invalid one throws a clear per-field
error at boot.

### Serving assets from a CDN (`build.publicPath`)

`build.publicPath` (default `""`, meaning today's root-relative URLs) is
prefixed onto every `<script src>`/`<link href>` this framework emits for
`/static/*` — set it to a CDN origin to serve the built JS/CSS from there
instead of the app's own server:

```ts
export default {
  build: { publicPath: "https://cdn.example.com" },
} as Config;
```

Mutually exclusive with `build.staticFiles`' `file://`-relative rewriting
(an absolute CDN origin makes root-relative-vs-relative moot) — set at
most one of the two.

`app.config.ts` is resolved relative to `process.cwd()`, not to this
package's own location — this framework is meant to be usable as a
dependency, so config resolution has to work correctly however deep it
ends up inside a consumer's `node_modules`.

### `DEV` / `BUILD` env vars

Two env vars pick which of the three modes `src/index.tsx` boots into
(`src/constants/values.ts`'s `isDev`/`isBuild`, read once at startup):

- `DEV=true` — dev mode: disables JS minification (`clientUtils.ts`) and
  flips on the dev-only HMR client script (`HtmlTemplate.tsx`). Set by the
  `hot` script.
- `BUILD=true` — build mode: runs the static-site build (`build()`) instead
  of starting a server. Set by the `build` script.
- Neither set — plain dev server, no HMR client, minification per
  `build.minify` in `app.config.ts`. This is the `dev` script.

**Don't put these in `.env`.** Bun loads `.env` automatically (see
`CLAUDE.md`), but these two flags are meant to describe a single
invocation, not a persistent setting for the whole project — they're
already set inline by the `hot`/`build` scripts in `package.json`
(`DEV=true bun --hot run src/index.tsx`, `BUILD=true bun run src/index.tsx`).
A leftover `BUILD=true` in `.env` would silently make `bun run dev` run the
static build instead of starting a server; a leftover `DEV=true` would leave
production builds unminified. Since `.env` applies to every invocation in
the project regardless of which script you ran, these two need to stay
script-scoped instead.

## SCSS

`.scss` files anywhere under `scss.include` are bundled and served at
`/static/styles.css`, both in dev (recompiled on change, pushed over the
HMR websocket) and in the static build. Two ways to share styles across
files, and they compose:

- **Entry files** (any `.scss` file without a leading `_`) are
  concatenated into one flat source and compiled together — a plain,
  un-`@use`'d `$variable`/`@mixin` defined in one entry is visible to every
  other entry, in file order (a file named `variables.scss`/`mixins.scss`
  sorts first, so it's defined before anything that uses it). This is the
  original, zero-ceremony model — fine for a small app's shared
  variables/mixins.
- **Partials** (`_name.scss`, Sass's own "not meant to stand alone"
  convention) are *not* dumped into that flat source — they're resolved
  properly, via real Sass modules, when an entry file writes
  `@use "name"` or `@forward "name"`, matched against `scss.include`'s
  directories the same way Dart Sass resolves any load-path module. Use
  this when you want an isolated module scope (no risk of a same-named
  `$variable` colliding with one from an unrelated file) instead of
  relying on load order.

Mixing the two for the *same* file doesn't work — a partial that's both
bare-concatenated (impossible, partials are never concatenated) and
`@use`'d would double-define its members either way, which is exactly the
"this module and the new module both define ..." error Dart Sass throws
if you try. A relative `@use "./foo"` still won't resolve (the
concatenated blob has no file URL for `./` to be relative to); name it
bare (`@use "foo"`) and let `scss.include` find it.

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
