
Default to using Bun instead of Node.js.

- Use `bun <file>` instead of `node <file>` or `ts-node <file>`
- Use `bun test` instead of `jest` or `vitest`
- Use `bun build <file.html|file.ts|file.css>` instead of `webpack` or `esbuild`
- Use `bun install` instead of `npm install` or `yarn install` or `pnpm install`
- Use `bun run <script>` instead of `npm run <script>` or `yarn run <script>` or `pnpm run <script>`
- Use `bunx <package> <command>` instead of `npx <package> <command>`
- Bun automatically loads .env, so don't use dotenv.

## APIs

- `Bun.serve()` supports WebSockets, HTTPS, and routes. Don't use `express`.
- `bun:sqlite` for SQLite. Don't use `better-sqlite3`.
- `Bun.redis` for Redis. Don't use `ioredis`.
- `Bun.sql` for Postgres. Don't use `pg` or `postgres.js`.
- `WebSocket` is built-in. Don't use `ws`.
- Prefer `Bun.file` over `node:fs`'s readFile/writeFile
- Bun.$`ls` instead of execa.

## Testing

Use `bun test` to run tests.

```ts#index.test.ts
import { test, expect } from "bun:test";

test("hello world", () => {
  expect(1).toBe(1);
});
```

## Frontend

Use HTML imports with `Bun.serve()`. Don't use `vite`. HTML imports fully support React, CSS, Tailwind.

Server:

```ts#index.ts
import index from "./index.html"

Bun.serve({
  routes: {
    "/": index,
    "/api/users/:id": {
      GET: (req) => {
        return new Response(JSON.stringify({ id: req.params.id }));
      },
    },
  },
  // optional websocket support
  websocket: {
    open: (ws) => {
      ws.send("Hello, world!");
    },
    message: (ws, message) => {
      ws.send(message);
    },
    close: (ws) => {
      // handle close
    }
  },
  development: {
    hmr: true,
    console: true,
  }
})
```

HTML files can import .tsx, .jsx or .js files directly and Bun's bundler will transpile & bundle automatically. `<link>` tags can point to stylesheets and Bun's CSS bundler will bundle.

```html#index.html
<html>
  <body>
    <h1>Hello, world!</h1>
    <script type="module" src="./frontend.tsx"></script>
  </body>
</html>
```

With the following `frontend.tsx`:

```tsx#frontend.tsx
import React from "react";
import { createRoot } from "react-dom/client";

// import .css files directly and it works
import './index.css';

const root = createRoot(document.body);

export default function Frontend() {
  return <h1>Hello, world!</h1>;
}

root.render(<Frontend />);
```

Then, run index.ts

```sh
bun --hot ./index.ts
```

For more information, read the Bun API docs in `node_modules/bun-types/docs/**.mdx`.

## SSR / hydration

Page and component files (`app-src/**/*.tsx`, `src/components/**/*.tsx`) render
on the server (SSR) and then again on the client during hydration, from the
same source. Render output must be a pure function of props/state — no
`Date.now()`, `Math.random()`, `new Date()`, or other non-deterministic reads
during render, and no `document`/`window` access outside `useEffect` (see
`mount.tsx`'s `typeof document === "undefined"` guard for the pattern). Any
of that during render makes the server and client produce different markup,
which breaks hydration. `bun run lint` enforces this via
`react-hooks/purity`.

## Linting

`bun run lint` runs ESLint (`eslint.config.js`). It intentionally leaves
`@typescript-eslint/no-unused-vars` and `@typescript-eslint/no-explicit-any`
off, mirroring `tsconfig.json`'s own disabled strict flags. `bun run
typecheck` runs `tsc --noEmit` on its own; `bun run check` runs both lint and
typecheck together, one command for the full style + type sweep.

## Running tests

Use `bun run test`, not plain `bun test` — it's two separate invocations:

```json
"test": "bun test --coverage --path-ignore-patterns '**/*.client.test.tsx' && bun test --coverage --preload ./tests/dom-preload.ts client.test"
```

Test files that need a real DOM (hydration, `Portal`'s client-side behavior,
click handlers) are named `*.client.test.tsx` and register happy-dom once,
process-wide, via `tests/dom-preload.ts`. Every other test file assumes
`typeof document === "undefined"` to exercise genuine server-render code
paths — a `document` leaking in would silently break them.

They can't run together in one `bun test` invocation. Confirmed two ways:
- `--isolate` (which would otherwise scope happy-dom per file) is itself
  incompatible with this repo's top-level-await config singleton
  (`src/constants/values.ts`'s `export const config = await loadConfig()`)
  — it throws `Cannot access 'config' before initialization`, reproducible
  even for a single file, unrelated to any cross-file race.
- Without `--isolate`, multiple `*.client.test.tsx` files each registering/
  unregistering happy-dom via their own `beforeAll`/`afterAll` while bun
  test runs files concurrently in one process produces a real "multiple
  renderers concurrently rendering the same context provider" warning.

New DOM-dependent test files must follow the `*.client.test.tsx` naming
convention and skip their own `registerDom()`/`unregisterDom()` calls —
the preload already covers the whole invocation.

Coverage is reported per-invocation, so a file touched by both runs (e.g.
`ElementProvider.tsx`, `mount.tsx`) shows partial coverage in each report
individually — check whether the gap in one run's report is closed by the
other before treating it as a real hole.
