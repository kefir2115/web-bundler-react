import { createContext, useContext, type ReactNode } from "react";

const RouteParamsContext = createContext<Record<string, string>>({});

export function RouteParamsProvider({
  params,
  children,
}: {
  params: Record<string, string>;
  children?: ReactNode;
}) {
  return (
    <RouteParamsContext.Provider value={params}>{children}</RouteParamsContext.Provider>
  );
}

// Reads the current route's dynamic segments, e.g. <Route path="/product/:id">
// -> useParams<{ id: string }>() === { id: "42" }. Same value on the server
// (server.tsx passes Hono's c.req.param()) and after hydration (mount.tsx
// re-derives it from window.location.pathname against the route pattern),
// so it never causes a hydration mismatch.
export function useParams<T extends Record<string, string> = Record<string, string>>(): T {
  return useContext(RouteParamsContext) as T;
}
