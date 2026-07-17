import {
  Children,
  isValidElement,
  type ComponentType,
  type ReactElement,
  type ReactNode,
} from "react";

// Router/Route never actually render — they're a declarative container the
// framework walks (collectRoutes) to build a path -> component table, the
// same "invisible JSX container" trick ElementProvider's Head/Portal use.
export function Router({ children }: { children?: ReactNode }) {
  return null;
}

export function Route(_props: { path: string; component: ComponentType }) {
  return null;
}

export function collectRoutes(router: ReactElement): Record<string, ComponentType> {
  const routes: Record<string, ComponentType> = {};

  Children.forEach((router.props as { children?: ReactNode }).children, (child) => {
    if (isValidElement(child) && child.type === Route) {
      const { path, component } = child.props as {
        path: string;
        component: ComponentType;
      };
      routes[path] = component;
    }
  });

  return routes;
}

// A route path segment prefixed with ":" (e.g. "/product/:id") matches any
// single path segment, binding it under that name. Used both server-side
// (SSR embeds the pattern in the generated client entry) and client-side
// (hydration re-derives params from window.location.pathname against the
// same pattern), so params come out identical on both renders.
export function matchPath(routePath: string, pathname: string): Record<string, string> | null {
  const routeParts = routePath.split("/").filter(Boolean);
  const pathParts = pathname.split("/").filter(Boolean);
  if (routeParts.length !== pathParts.length) return null;

  const params: Record<string, string> = {};
  for (let i = 0; i < routeParts.length; i++) {
    const routePart = routeParts[i]!;
    const pathPart = pathParts[i]!;
    if (routePart.startsWith(":")) {
      params[routePart.slice(1)] = decodeURIComponent(pathPart);
    } else if (routePart !== pathPart) {
      return null;
    }
  }

  return params;
}

// Client-side counterpart to Hono's own dynamic-segment routing (which the
// server uses directly via app.get("/product/:id", ...)) — mountRouter has
// no Hono context, so it needs its own matcher over the same route table.
export function matchRoute(
  routes: Record<string, ComponentType>,
  pathname: string,
): { component: ComponentType; params: Record<string, string> } | null {
  for (const [routePath, component] of Object.entries(routes)) {
    const params = matchPath(routePath, pathname);
    if (params) return { component, params };
  }

  return null;
}
