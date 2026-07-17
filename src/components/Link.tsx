import type { AnchorHTMLAttributes } from "react";

// Renders a plain <a href> — works with zero JS (SSR, no-JS clients, right-
// click/open-in-new-tab all behave normally) — marked with data-client-link
// so navigation.ts's single delegated click listener knows to intercept it
// for a client-side transition instead of a full page reload. Opt-in on
// purpose: existing <a href> elsewhere in an app keep doing full reloads
// unless authors choose <Link>, so this can't change behavior of any page
// that predates it.
export function Link({
  to,
  ...rest
}: { to: string } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href">) {
  return <a href={to} data-client-link="true" {...rest} />;
}
