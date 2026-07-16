import { useEffect, version, type ComponentType, type ReactElement } from "react";
import { hydrateRoot } from "react-dom/client";
import { collectRoutes } from "@components/Router";

export function mountRouter(router: ReactElement) {
  if (typeof document === "undefined") return;

  const routes = collectRoutes(router);
  const matched = routes[window.location.pathname];
  if (!matched) return;
  const Page: ComponentType = matched;

  const rootEl = document.getElementById("root")!;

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

    return <Page />;
  }

  hydrateRoot(rootEl, <Root />);
}
