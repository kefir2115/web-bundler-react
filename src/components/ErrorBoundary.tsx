import { Component, type ErrorInfo, type ReactNode } from "react";

// React error boundaries have to be class components — there's no hooks
// equivalent (no useErrorBoundary), because the mechanism relies on two
// lifecycle methods React only invokes on class instances. Framework-
// provided here as the one class component in an otherwise all-function
// codebase, so app code never has to write its own.
//
// CLIENT-SIDE ONLY, for now: a throw in `children` after hydration (a click
// handler, an effect, a re-render) is caught here and replaced with
// `fallback`, same as any React app (confirmed with a real DOM in
// ErrorBoundary.client.test.tsx). During SSR it does NOT catch — confirmed
// directly (see ErrorBoundary.test.tsx) that Bun's own react-dom/server
// build (react-dom-server.bun.development.js, resolved via react-dom's
// "bun" package-export condition) never calls getDerivedStateFromError/
// componentDidCatch; a throwing descendant still rejects the whole render
// regardless of a boundary above it. That's a gap in Bun's build, not this
// component — the standard Node/edge-light react-dom/server builds do
// support it. Until Bun's build catches up, an SSR-time throw is instead
// handled at the top, in server.tsx's own try/catch around
// renderToReadableStream (→ a real 500 response) — this component can't
// prevent that, only soften it for anything that throws after hydration.
interface Props {
  children?: ReactNode;
  // Rendered in place of `children` once an error is caught. A function so
  // the fallback can surface the actual error (e.g. a message), not just a
  // static "something went wrong".
  fallback: ReactNode | ((error: Error) => ReactNode);
  // Reported for observability (SSR: server console; client: browser
  // console/error-tracking) — the fallback UI itself doesn't need to know
  // about this, so it's a separate optional hook rather than baked into
  // `fallback`.
  onError?: (error: Error, info: ErrorInfo) => void;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    this.props.onError?.(error, info);
  }

  override render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    return typeof this.props.fallback === "function" ? this.props.fallback(error) : this.props.fallback;
  }
}
