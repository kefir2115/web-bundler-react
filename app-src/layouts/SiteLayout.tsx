import type { ReactNode } from "react";
import { Link } from "@components/Link";

// Applied per-route via <Route layout={SiteLayout}>, not globally — shared
// chrome (nav here) no longer needs to be manually re-imported into every
// page that wants it, but a page is free to opt out (see Home, which
// doesn't use it).
export function SiteLayout({ children }: { children?: ReactNode }) {
  return (
    <div>
      <nav>
        <Link to="/">Home</Link> <Link to="/about">About</Link>
      </nav>
      {children}
      <footer>SiteLayout footer</footer>
    </div>
  );
}
