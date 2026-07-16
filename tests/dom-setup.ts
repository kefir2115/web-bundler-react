import { GlobalRegistrator } from "@happy-dom/global-registrator";

// Called once, process-wide, via `bun test --preload` for the dedicated
// *.client.test.tsx run (see dom-preload.ts) — not a per-file
// register/unregister, since multiple client test files each doing their
// own beforeAll/afterAll while running in the same process caused a real
// "multiple renderers concurrently rendering the same context provider"
// warning (confirmed).
export function registerDom() {
  // Without a real http(s) URL, happy-dom's default location isn't a proper
  // URL — history.pushState(null, "", "/some-path") silently fails to
  // update window.location.pathname (confirmed: it stays "blank").
  GlobalRegistrator.register({ url: "http://localhost/" });
  // react's act() checks this flag before allowing act(...) calls.
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
}
