import { createContext, useContext, type ReactNode } from "react";

const SearchParamsContext = createContext<string>("");

export function SearchParamsProvider({
  search,
  children,
}: {
  // Raw query string (e.g. "?tag=a&tag=b"), not a parsed object — kept as a
  // plain string so it's trivial to pass down from either side: server.tsx
  // reads it straight off the request URL, mount.tsx off
  // window.location.search, no parsing needed until useSearchParams() asks.
  search: string;
  children?: ReactNode;
}) {
  return <SearchParamsContext.Provider value={search}>{children}</SearchParamsContext.Provider>;
}

// Reads the current request's query string as a real URLSearchParams (the
// stdlib already parses repeated keys, encoding, etc. — no reason to
// reinvent that as a custom Record<string, string> type). Same value on the
// server (server.tsx reads it off the request URL) and after hydration
// (mount.tsx reads window.location.search), so it never causes a hydration
// mismatch. Read-only, like useParams() — this framework has no client-side
// state to push a new search string back into.
export function useSearchParams(): URLSearchParams {
  return new URLSearchParams(useContext(SearchParamsContext));
}
