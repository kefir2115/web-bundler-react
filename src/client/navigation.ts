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

// Fetches the target route's real SSR output (the same HTML server.tsx
// would send for a full page load), swaps #root for its <div id="root">
// content, and dynamically imports that route's own hydration script —
// which re-runs hydratePage(Page, pattern) against the markup just swapped
// in. Since that markup IS genuine SSR output for the target route, hydrate
// (not a fresh client render) is correct and mismatch-free, and every
// existing per-route script/param/layout mechanism gets reused as-is — no
// second code path to keep in sync with the server-rendered one.
export async function navigate(path: string, deps: NavigateDeps = realDeps): Promise<void> {
  const res = await deps.fetchImpl(path);
  if (!res.ok) {
    window.location.href = path; // fall back to a real navigation
    return;
  }

  const html = await res.text();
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

  await deps.importModule(new URL(script.src, window.location.href).href);
}

let installed = false;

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
// the browser's own back/forward buttons the same way. Guarded so importing
// this more than once in the same page (it can't happen in practice, but
// costs nothing to guard) never attaches duplicate listeners.
export function initClientNavigation(): void {
  if (installed || typeof document === "undefined") return;
  installed = true;

  document.addEventListener("click", onClick);
  window.addEventListener("popstate", onPopState);
}
