import { useEffect, version, type ComponentType, type ReactElement } from "react";
import { hydrateRoot } from "react-dom/client";
import { collectRoutes, matchPath, matchRoute } from "@components/Router";
import { RouteParamsProvider } from "@components/providers/RouteParamsProvider";

function mountPage(rootEl: HTMLElement, Page: ComponentType, params: Record<string, string>) {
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
        <Page />
      </RouteParamsProvider>
    );
  }

  hydrateRoot(rootEl, <Root />);
}

export function mountRouter(router: ReactElement) {
  if (typeof document === "undefined") return;

  const routes = collectRoutes(router);
  const matched = matchRoute(routes, window.location.pathname);
  if (!matched) return;

  mountPage(document.getElementById("root")!, matched.component, matched.params);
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
