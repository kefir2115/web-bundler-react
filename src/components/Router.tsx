import {
  Children,
  isValidElement,
  type ComponentType,
  type ReactElement,
  type ReactNode,
} from "react";

// A layout wraps a page's content (nav/footer/chrome), so it needs to
// accept children — plain ComponentType (from "react") doesn't declare that
// prop.
export type LayoutComponent = ComponentType<{ children?: ReactNode }>;

// Router/Route never actually render — they're a declarative container the
// framework walks (collectRoutes) to build a path -> component table, the
// same "invisible JSX container" trick ElementProvider's Head/Portal use.
export function Router({ children }: { children?: ReactNode }) {
  return null;
}

export function Route(
  _props: { path: string; component: ComponentType; notFound?: boolean; layout?: LayoutComponent },
) {
  return null;
}

export interface CollectedRoutes {
  routes: Record<string, ComponentType>;
  // The path of the Route marked notFound, if any — server.tsx renders its
  // component (with a real 404 status) for any request that matches no
  // other route, on top of that route still working normally for anyone
  // who navigates to its own path directly.
  notFoundPath?: string;
  // Sparse: only present for paths whose Route declared a `layout`. Kept
  // separate from `routes` (rather than composing Layout+Page into one
  // component here) because the client build derives each page's own
  // hydration entry from real files on disk by component name
  // (@build/routeEntries's resolveEntryPaths) — an inline wrapper created
  // here would have neither a real backing file nor Page's own name, so the
  // client bundle wouldn't find it. Layout composition instead happens
  // identically on both sides: server.tsx renders Layout+Page directly, and
  // resolveEntryPaths/generateEntryFiles resolve the Layout's file the same
  // way it resolves Page's and generate an entry that composes them the
  // same way — so SSR and hydration markup always match.
  layouts: Record<string, LayoutComponent>;
}

export function collectRoutes(router: ReactElement): CollectedRoutes {
  const routes: Record<string, ComponentType> = {};
  const layouts: Record<string, LayoutComponent> = {};
  let notFoundPath: string | undefined;

  Children.forEach((router.props as { children?: ReactNode }).children, (child) => {
    if (isValidElement(child) && child.type === Route) {
      const { path, component, notFound, layout } = child.props as {
        path: string;
        component: ComponentType;
        notFound?: boolean;
        layout?: LayoutComponent;
      };
      routes[path] = component;
      if (layout) layouts[path] = layout;
      validateRoutePattern(path);

      if (notFound) {
        if (isDynamicRoute(path)) {
          throw new Error(
            `Route "${path}" can't be marked notFound — it has to be static, since it renders for arbitrary unmatched paths.`,
          );
        }
        if (notFoundPath && notFoundPath !== path) {
          throw new Error(
            `Multiple routes marked notFound ("${notFoundPath}" and "${path}") — only one Route can be the 404 page.`,
          );
        }
        notFoundPath = path;
      }
    }
  });

  return { routes, notFoundPath, layouts };
}

// A route is "dynamic" — needs param matching rather than an exact string
// compare — if it has a ":name" segment (required or optional) or a
// trailing "*name" segment (catch-all, one or more segments). Shared by
// matchRoute (below), slugFromRoute (@build/routeEntries — needs a reserved
// slug prefix for any of them), and the static build (@build/index — none
// of them has a single param value to prerender into one HTML file).
export function isDynamicRoute(routePath: string): boolean {
  return routePath.includes(":") || routePath.includes("*");
}

function isOptionalSegment(segment: string): boolean {
  return segment.startsWith(":") && segment.endsWith("?");
}

// Fails loudly on a route pattern that can never match unambiguously:
// - a catch-all ("*name") anywhere but the last segment.
// - a required segment (literal, or ":name" without "?") after an optional
//   one ("/a/:b?/c" is ambiguous — matching "/a/x" against it, is "x" c or
//   b?). Optional segments must be trailing, so a route is either building
//   up required segments, then optional ones, then (optionally) a
//   catch-all — never optional-then-required. Called both eagerly, by
//   collectRoutes (so a bad pattern fails at app startup, not on whichever
//   request happens to reach it first), and defensively inside matchPath
//   itself for any other caller.
export function validateRoutePattern(routePath: string): void {
  const parts = routePath.split("/").filter(Boolean);

  const catchAllIndex = parts.findIndex((part) => part.startsWith("*"));
  if (catchAllIndex !== -1 && catchAllIndex !== parts.length - 1) {
    throw new Error(`Catch-all segment "${parts[catchAllIndex]}" in route "${routePath}" must be the last segment.`);
  }

  const fixedParts = catchAllIndex === -1 ? parts : parts.slice(0, catchAllIndex);
  const firstOptionalIndex = fixedParts.findIndex(isOptionalSegment);
  if (firstOptionalIndex === -1) return;

  for (let i = firstOptionalIndex + 1; i < fixedParts.length; i++) {
    if (!isOptionalSegment(fixedParts[i]!)) {
      throw new Error(
        `Route "${routePath}" has a required segment ("${fixedParts[i]}") after an optional one ` +
          `("${fixedParts[firstOptionalIndex]}") — optional segments must be trailing, with no required ` +
          `segment (dynamic or literal) after them.`,
      );
    }
  }
}

// A route path segment prefixed with ":" (e.g. "/product/:id") matches any
// single path segment, binding it under that name. ":name?" (e.g.
// "/posts/:year/:month?") makes it optional — it binds if the URL has a
// segment there, and is simply absent from the returned params (no empty-
// string entry) otherwise; optional segments fill left to right, so
// "/posts/2024" against "/posts/:year/:month?/:day?" binds only year. A
// trailing segment prefixed with "*" (e.g. "/docs/*rest") is a catch-all:
// it binds every remaining path segment, joined back with "/", under that
// name — "/docs/*rest" matching "/docs/a/b/c" binds rest = "a/b/c". Used
// both server-side (SSR embeds the pattern in the generated client entry)
// and client-side (hydration re-derives params from window.location.pathname
// against the same pattern), so params come out identical on both renders.
export function matchPath(routePath: string, pathname: string): Record<string, string> | null {
  validateRoutePattern(routePath);

  const routeParts = routePath.split("/").filter(Boolean);
  const pathParts = pathname.split("/").filter(Boolean);

  const catchAllIndex = routeParts.findIndex((part) => part.startsWith("*"));
  const hasCatchAll = catchAllIndex !== -1;
  const fixedParts = hasCatchAll ? routeParts.slice(0, catchAllIndex) : routeParts;

  const firstOptionalIndex = fixedParts.findIndex(isOptionalSegment);
  const requiredCount = firstOptionalIndex === -1 ? fixedParts.length : firstOptionalIndex;
  const optionalCount = fixedParts.length - requiredCount;

  // The mandatory prefix (everything before any optional segment) must be
  // present no matter what.
  if (pathParts.length < requiredCount) return null;

  // Optional segments fill left to right with whatever's left over, up to
  // however many the pattern declares.
  const filledOptionalCount = Math.min(optionalCount, pathParts.length - requiredCount);
  const totalFixedConsumed = requiredCount + filledOptionalCount;

  // Without a catch-all, every path segment must be spoken for (otherwise
  // "/about/extra" would wrongly match "/about"). With one, it needs at
  // least one segment of its own to bind on top of the fixed prefix.
  if (hasCatchAll ? pathParts.length < totalFixedConsumed + 1 : pathParts.length !== totalFixedConsumed) {
    return null;
  }

  const params: Record<string, string> = {};
  for (let i = 0; i < totalFixedConsumed; i++) {
    const routePart = fixedParts[i]!;
    const pathPart = pathParts[i]!;
    if (routePart.startsWith(":")) {
      const name = isOptionalSegment(routePart) ? routePart.slice(1, -1) : routePart.slice(1);
      params[name] = decodeURIComponent(pathPart);
    } else if (routePart !== pathPart) {
      return null;
    }
  }

  if (hasCatchAll) {
    const name = routeParts[catchAllIndex]!.slice(1);
    params[name] = pathParts.slice(totalFixedConsumed).map(decodeURIComponent).join("/");
  }

  return params;
}

// Three precedence tiers, most-specific first: static routes, then plain
// dynamic/optional routes (":id"), then catch-alls ("*rest") — a catch-all
// is deliberately the most general kind of route (it exists to soak up
// "everything else under this prefix"), so a more specific route of either
// other kind should always win a path that happens to match both (e.g.
// "/docs/:id" over "/docs/*rest"). Shared by matchRoute (below) and
// server.tsx, which has to register routes with Hono in this same order —
// confirmed live that Hono itself resolves two of its own overlapping
// dynamic patterns by *registration* order, not specificity, so getting the
// real server's precedence right means controlling that order ourselves,
// the same way the static-vs-dynamic case already relied on before this.
export function routeTier(routePath: string): 0 | 1 | 2 {
  if (routePath.includes("*")) return 2;
  if (isDynamicRoute(routePath)) return 1;
  return 0;
}

// Client-side counterpart to Hono's own dynamic-segment routing (which the
// server uses directly via app.get("/product/:id", ...)) — for a consumer
// building their own client-side matching on top of collectRoutes(), there's
// no Hono context in the browser, so this is the matcher over the same route
// table. Checked in the same three tiers as routeTier, regardless of
// declaration order. Any time a path matches two different tiers, that's
// almost certainly a routing mistake, so it's flagged loudly rather than
// left to silently depend on which one happened to match first.
export function matchRoute(
  routes: Record<string, ComponentType>,
  pathname: string,
): { component: ComponentType; params: Record<string, string> } | null {
  const entries = Object.entries(routes);
  const staticEntries = entries.filter(([routePath]) => routeTier(routePath) === 0);
  const plainDynamicEntries = entries.filter(([routePath]) => routeTier(routePath) === 1);
  const catchAllEntries = entries.filter(([routePath]) => routeTier(routePath) === 2);

  const findMatch = (candidates: [string, ComponentType][]) =>
    candidates.find(([routePath]) => matchPath(routePath, pathname));

  for (const [routePath, component] of staticEntries) {
    const params = matchPath(routePath, pathname);
    if (!params) continue;

    const shadowed = findMatch(plainDynamicEntries) ?? findMatch(catchAllEntries);
    if (shadowed) {
      console.warn(
        `Route "${pathname}" matches both static route "${routePath}" and dynamic route "${shadowed[0]}" — ` +
          `"${routePath}" wins, but this ambiguity should be resolved by renaming one of the routes.`,
      );
    }

    return { component, params };
  }

  for (const [routePath, component] of plainDynamicEntries) {
    const params = matchPath(routePath, pathname);
    if (!params) continue;

    const shadowed = findMatch(catchAllEntries);
    if (shadowed) {
      console.warn(
        `Route "${pathname}" matches both dynamic route "${routePath}" and catch-all route "${shadowed[0]}" — ` +
          `"${routePath}" wins, but this ambiguity should be resolved by renaming one of the routes.`,
      );
    }

    return { component, params };
  }

  for (const [routePath, component] of catchAllEntries) {
    const params = matchPath(routePath, pathname);
    if (params) return { component, params };
  }

  return null;
}

// Hono's own router understands ":id" the same way we do, but not our
// "*name" catch-all shorthand — it needs ":name{.+}" (a named, greedy,
// slash-matching regex capture) for the same effect. Translating at
// registration time keeps route declarations in one shared syntax
// (matchPath, slugFromRoute, and Hono's own app.get() all read the same
// "/docs/*rest") instead of asking route authors to write Hono's own regex
// form directly.
export function toHonoPattern(routePath: string): string {
  return routePath.replace(/\*([^/]+)/g, ":$1{.+}");
}
