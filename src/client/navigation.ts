import { unmountCurrentPage } from "./mount";

// Pure decision logic, exported separately from the DOM/network side effects
// below so it's testable without a real browser click event or network.
export function isInterceptableClick(e: Pick<MouseEvent, "defaultPrevented" | "button" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey">): boolean {
  return !e.defaultPrevented && e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
}

// null for anything not meant for client-side navigation: cross-origin, or
// no <Link>-rendered anchor in the click's ancestry at all.
export function resolveInternalHref(link: HTMLAnchorElement | null, currentOrigin: string): string | null {
  if (!link) return null;
  const url = new URL(link.href, currentOrigin);
  if (url.origin !== currentOrigin) return null;
  return url.pathname + url.search;
}

interface NavigateDeps {
  fetchImpl: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  importModule: (specifier: string) => Promise<unknown>;
}

const realDeps: NavigateDeps = {
  fetchImpl: (input, init) => fetch(input, init),
  importModule: (specifier) => import(/* @vite-ignore */ specifier),
};

// Both properties on `window`, not module-scope state — see mount.tsx's
// __reactSsrCurrentRoot comment for why: each route's dev-mode script is its
// own self-contained bundle (no shared chunk), so a module-scope `let
// installed` would reset to false in every freshly-imported page's copy of
// this module, stacking a duplicate click/popstate listener on every single
// navigation (confirmed: after a few navigations, one real click fired the
// handler N times concurrently, racing multiple navigate() calls against the
// same #root — the same crash mountPage's fix addresses, from the other
// direction). __reactSsrNavToken guards navigate() itself: if two calls ever
// overlap (e.g. a double-click before the first resolves), only the most
// recently started one is allowed to touch the DOM — an older, still-in-
// flight call notices it's been superseded and quietly abandons rather than
// racing.
declare global {
  interface Window {
    __reactSsrNavInstalled?: boolean;
    __reactSsrNavToken?: number;
  }
}

// Fetches the target route's real SSR output (the same HTML server.tsx
// would send for a full page load), swaps #root for its <div id="root">
// content, and dynamically imports that route's own hydration script —
// which re-runs hydratePage(Page, pattern) against the markup just swapped
// in. Since that markup IS genuine SSR output for the target route, hydrate
// (not a fresh client render) is correct and mismatch-free, and every
// existing per-route script/param/layout mechanism gets reused as-is — no
// second code path to keep in sync with the server-rendered one.
export async function navigate(path: string, deps: NavigateDeps = realDeps): Promise<void> {
  const token = (window.__reactSsrNavToken = (window.__reactSsrNavToken ?? 0) + 1);
  const isCurrent = () => window.__reactSsrNavToken === token;

  const res = await deps.fetchImpl(path);
  if (!isCurrent()) return; // a newer navigate() call has since started

  if (!res.ok) {
    window.location.href = path; // fall back to a real navigation
    return;
  }

  const html = await res.text();
  if (!isCurrent()) return;

  const doc = new DOMParser().parseFromString(html, "text/html");
  const newRoot = doc.getElementById("root");
  const rootEl = document.getElementById("root");
  const script = doc.querySelector<HTMLScriptElement>('script[type="module"][src]');

  if (!newRoot || !rootEl || !script?.src) {
    window.location.href = path; // page didn't look like one of ours — don't guess
    return;
  }

  // Unmount before touching the DOM: the outgoing tree needs to still find
  // what it expects (including anything it portaled into document.head) in
  // order to clean itself up correctly.
  unmountCurrentPage();
  rootEl.innerHTML = newRoot.innerHTML;

  if (!isCurrent()) return; // superseded while importing would still hydrate stale content

  // Content-hashed script URLs are stable per build, so revisiting a route
  // already visited once this page session would resolve to the exact same
  // import() specifier — which the browser's module cache short-circuits
  // without re-running its top-level code (hydratePage()/initClientNavigation()
  // never fire again). Confirmed live in a real browser: navigating
  // Home -> About -> Home left Home's freshly-swapped-in markup completely
  // un-hydrated the second time, so its own click handlers (e.g. Home's
  // counter) silently did nothing. Appending a cache-busting query param
  // (the nav token, already unique per call) makes every navigation resolve
  // to a distinct module specifier, forcing a fresh module evaluation each
  // time — the underlying HTTP request may still be served from cache, this
  // only defeats the browser's *module* cache, not its network one.
  const importUrl = new URL(script.src, window.location.href);
  importUrl.searchParams.set("_navToken", String(token));
  await deps.importModule(importUrl.href);
}

function onClick(e: MouseEvent) {
  if (!isInterceptableClick(e)) return;

  const link = (e.target as HTMLElement | null)?.closest?.<HTMLAnchorElement>("a[data-client-link]") ?? null;
  const href = resolveInternalHref(link, window.location.origin);
  if (!href) return;

  e.preventDefault();
  history.pushState(null, "", href);
  void navigate(href);
}

function onPopState() {
  void navigate(window.location.pathname + window.location.search);
}

// Called once per page load by every generated per-route entry file
// (alongside hydratePage) — a single delegated click listener handles every
// <Link> on the page regardless of how many render, and popstate handles
// the browser's own back/forward buttons the same way. Guarded (via
// window.__reactSsrNavInstalled, see the comment above) so that every
// subsequent client-side navigation — each one re-running this same call
// from its own freshly-imported, separately-bundled script — never attaches
// a second copy of these listeners on top of the first.
export function initClientNavigation(): void {
  if (typeof document === "undefined" || window.__reactSsrNavInstalled) return;
  window.__reactSsrNavInstalled = true;

  document.addEventListener("click", onClick);
  window.addEventListener("popstate", onPopState);
}
