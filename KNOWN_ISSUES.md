# Known issues

Problems identified during review. Descriptions only — no proposed fixes.

## 1. SCSS cascade order depends on filename substring matching

`src/client/scss.ts`, `getAllScssFiles`'s sort comparator:

```ts
const isAConfig = a.name.includes("variable") || a.name.includes("mixin") || a.name.includes("reset");
```

Entry files (any `.scss` file without a leading `_`) are concatenated into
one flat source before compilation, and this comparator decides which
files go first — anything whose filename contains the substring
`"variable"`, `"mixin"`, or `"reset"` sorts ahead of everything else, then
falls back to alphabetical. This is a substring match, not a whole-word or
whole-filename match, and it is not validated or enforced anywhere — a
file can accidentally opt into "sorts first" (or fail to) purely by what
its name happens to contain.

**How to reproduce a misfire:** create `app-src/resetPassword.scss`
containing ordinary page styles (no reset intent at all). Because its name
contains `"reset"`, it sorts ahead of files like `app.scss`, changing
cascade order for any selector it shares with a later file — with no
warning, lint error, or test failure, since nothing in the build enforces
a relationship between "contains this substring" and "actually is a
reset/variables/mixins file."

A concrete, already-observed instance of this class of problem: renaming
`app-src/scss/_reset.scss` to `app-src/scss/reset.scss` (dropping the
leading underscore, which previously forced it first regardless of
filename) caused it to sort alphabetically instead — landing *after*
`app-src/pages/App.scss` — which let its `#root { background: unset; }`
rule silently override `App.scss`'s `#root { background-color: aquamarine; }`
in the compiled output. This was only caught by manually inspecting
`dist/static/styles.css` after a build; no automated check flagged it.

## 2. Route resolution and SCSS ordering both rely on naming conventions, not declarations

`src/build/routeEntries.ts`'s `resolveEntryPaths`/`exportNameMap` matches
a `<Route component={X} layout={Y}>` to its backing file purely by
`X.name`/`Y.name` against exported names scanned from every `.tsx` file
under the app directory (duplicate names and anonymous components now
throw explicit errors, but the underlying mechanism — "find the file by
matching the function's own name" — is still implicit, not a declared
mapping).

Combined with issue #1, two independent parts of the build (which file
backs a route, and what order SCSS files compile in) are both driven by
what a file or function happens to be *named*, rather than by an explicit
declaration checked at a single point. Neither mechanism cross-references
the other, so there's no single place to look to understand "how does
naming affect behavior here" — a contributor has to already know both
conventions exist to avoid tripping either one.

## 3. React error boundaries do not catch during SSR under Bun

`src/components/ErrorBoundary.tsx` is a standard React class-based error
boundary (`getDerivedStateFromError` + `componentDidCatch`). It works
during client-side rendering (verified in
`tests/src/components/ErrorBoundary.client.test.tsx`, a real DOM via
happy-dom). It does **not** catch errors during server-side rendering.

**Root cause:** under Bun, `react-dom/server` resolves via react-dom's
`"bun"` package-export condition to
`node_modules/react-dom/cjs/react-dom-server.bun.development.js`. That
build does not invoke `getDerivedStateFromError`/`componentDidCatch`
while rendering — a component that throws during
`renderToReadableStream` (or `renderToStaticMarkup`) rejects/throws the
entire render, regardless of any `ErrorBoundary` wrapping it. This is
inside Bun's bundled React build, not this project's code.

**How to reproduce:**

```tsx
import { Component } from "react";
import { renderToReadableStream } from "react-dom/server";

class EB extends Component<any, { err: any }> {
  state = { err: null };
  static getDerivedStateFromError(err: any) { return { err }; }
  render() {
    return this.state.err ? <span>fallback</span> : this.props.children;
  }
}
function Boom(): never { throw new Error("boom"); }

const stream = await renderToReadableStream(<EB><Boom /></EB>, {
  onError(err) { console.log("onError:", err.message); },
});
// onError fires, but the await above still rejects with "boom" —
// the fallback UI is never reached.
```

Practical effect: `server.tsx`'s route handlers wrap
`renderToReadableStream` in their own try/catch and return a plain 500
response for any render-time throw. `ErrorBoundary` cannot prevent that —
it only helps for errors that occur after hydration, on the client.
Documented in `src/components/ErrorBoundary.tsx`'s comment and in
`README.md`'s "Error handling" section, and pinned by
`tests/src/components/ErrorBoundary.test.tsx`'s
"SSR error recovery — currently NOT supported under Bun" describe block.

## 4. No data-fetching pattern

There is no documented or implemented convention for how a page component
obtains data before/during render — no loader function tied to a route,
no server action, no established fetch-in-component + Suspense example.
`app-src/pages/*.tsx` are all static/prop-free; none of them fetch
anything. A project adopting this framework has no example to follow for
what is normally a central concern of an SSR framework.

## 5. Single example app, unexercised at scale

The only application built on this framework is the one under `app-src/`
in this repo: a handful of pages, one shared layout, no nested layouts, no
second layout family, no large route table, no long history of routes
being added/renamed/removed. Behavior under growth — many routes, deeply
nested layouts, frequent renames — has not been exercised, so claims about
robustness at scale are unverified rather than disproven.
