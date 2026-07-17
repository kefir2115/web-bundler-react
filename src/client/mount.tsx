import { useEffect, version, type ComponentType } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { matchPath } from "@components/Router";
import { RouteParamsProvider } from "@components/providers/RouteParamsProvider";
import { SearchParamsProvider } from "@components/providers/SearchParamsProvider";

// Tracks the currently-mounted page so client-side navigation (@client/navigation)
// can unmount it — cleaning up its effects and any portaled <head> content
// (see ElementProvider.tsx's Portal) — before swapping in and hydrating the
// next page. Deliberately a property on `window`, not a module-scope `let`:
// each route's dev-mode script (src/build/routeEntries.ts's buildRouteScript)
// is its own self-contained bundle with no shared chunk, so a plain
// module-scope variable would give every navigated-to page its OWN, separate
// copy — unmountCurrentPage() in the new page's bundle would then never see
// the actually-mounted root from the previous bundle, leaving it live while
// its DOM got replaced out from under it (a real crash, confirmed:
// `removeChild` on a null parent once React tried to clean it up later).
// `window` is the one thing genuinely shared across every one of these
// separately-bundled scripts.
declare global {
  interface Window {
    __reactSsrCurrentRoot?: Root;
  }
}

function mountPage(rootEl: HTMLElement, Page: ComponentType, params: Record<string, string>) {
  window.__reactSsrCurrentRoot?.unmount();

  function Root() {
    useEffect(() => {
      // dev-script.js's HMR state-restore walks React's internal fiber
      // shape and can't `import` this itself (unbundled inline script) —
      // hand it the real version so it can warn if it's running against
      // a React it hasn't been verified with.
      window.dispatchEvent(
        new CustomEvent("app-hydrated", { detail: { reactVersion: version } }),
      );
    }, []);

    return (
      <RouteParamsProvider params={params}>
        <SearchParamsProvider search={window.location.search}>
          <Page />
        </SearchParamsProvider>
      </RouteParamsProvider>
    );
  }

  window.__reactSsrCurrentRoot = hydrateRoot(rootEl, <Root />);
}

// Used by generated per-route entry files, which already know their own
// page and route pattern — no route table lookup, so only that page's code
// ever ships to the client for that route. routePattern (e.g. "/product/:id")
// is matched against the real URL to recover the same params the server saw.
export function hydratePage(Page: ComponentType, routePattern?: string) {
  if (typeof document === "undefined") return;

  const params = routePattern ? (matchPath(routePattern, window.location.pathname) ?? {}) : {};
  mountPage(document.getElementById("root")!, Page, params);
}

// Called by @client/navigation right before it swaps #root's content for a
// client-navigated page, so the outgoing page's React tree (and anything it
// portaled into document.head) is torn down before the DOM it thinks it
// owns is replaced out from under it.
export function unmountCurrentPage(): void {
  window.__reactSsrCurrentRoot?.unmount();
  window.__reactSsrCurrentRoot = undefined;
}
