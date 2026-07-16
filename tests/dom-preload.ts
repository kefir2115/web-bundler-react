import { registerDom } from "./dom-setup";

// Used via `bun test --preload` for the dedicated *.client.test.tsx run —
// registers once, process-wide, for the whole invocation. No unregister:
// this process only ever runs DOM tests, so there's nothing to leak into.
registerDom();
