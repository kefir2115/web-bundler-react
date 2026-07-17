import type { ReactNode } from "react";
import { Link } from "@components/Link";
import { ErrorBoundary } from "@components/ErrorBoundary";

// Applied per-route via <Route layout={SiteLayout}>, not globally — shared
// chrome (nav here) no longer needs to be manually re-imported into every
// page that wants it, but a page is free to opt out (see Home, which
// doesn't use it).
//
// `children` (the page itself) is wrapped in an ErrorBoundary so a
// post-hydration crash (a click handler, an effect, a re-render) takes down
// just the page content, not the nav/footer chrome around it. This does NOT
// cover an SSR-time throw — see ErrorBoundary.tsx's own comment for why
// (a real, current gap in Bun's react-dom/server build); that case is
// server.tsx's own try/catch around renderToReadableStream, a real 500
// instead of a half-rendered page. Nav/footer are deliberately outside the
// boundary: they're static chrome with nothing that can throw, no reason to
// risk losing them too.
export function SiteLayout({ children }: { children?: ReactNode }) {
  return (
    <div>
      <nav>
        <Link to="/">Home</Link> <Link to="/about">About</Link>
      </nav>
      <ErrorBoundary
        fallback={(error) => <p role="alert">Something went wrong: {error.message}</p>}
        onError={(error) => console.error("[SiteLayout] page crashed:", error)}
      >
        {children}
      </ErrorBoundary>
      <footer>SiteLayout footer</footer>
    </div>
  );
}
