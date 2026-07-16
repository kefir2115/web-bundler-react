import {
  Children,
  cloneElement,
  createContext,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { renderToStaticMarkup } from "react-dom/server";

// useLayoutEffect warns when it runs during server rendering (it can't —
// there's no DOM). This component tree renders on both sides, so fall back
// to useEffect (a no-op there) on the server.
const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

interface Registry {
  targets: Record<string, HTMLElement | null>;
  register: (name: string, node: HTMLElement | null) => void;
  setHeadContent: (node: ReactNode) => void;
}

const SSR_HEAD_MARKER = "data-ssr-head";

// SSR can't stream <head> and then patch it once <Head> renders deep inside
// <body> — by the time React reaches <Head>, the <head> tag is already
// closed in the output. So we render the tree once, throwaway, purely to
// capture what <Head> was given, then splice that into the real <head>.
export function renderHeadForSSR(children: ReactNode): ReactNode {
  let collected: ReactNode = null;
  renderToStaticMarkup(
    <ElementProvider onHeadContent={(node) => (collected = node)}>
      {children}
    </ElementProvider>,
  );

  return Children.map(collected, (child) =>
    isValidElement(child)
      ? cloneElement(child as React.ReactElement<any>, { [SSR_HEAD_MARKER]: "true" })
      : child,
  );
}

const Context = createContext<Registry | null>(null);

function targetId(name: string) {
  return `element-place-${name}`;
}

// <head> only allows metadata content (title, link, meta, style, script,
// template, base) — a marker <div> there breaks the HTML parser, which
// implicitly closes <head> the moment it sees one and dumps everything
// after it into <body>. "head" is also a singleton that already exists as
// document.head, so it doesn't need a marker element at all.
const RESERVED_TARGETS: Record<string, () => HTMLElement | null> = {
  head: () => (typeof document !== "undefined" ? document.head : null),
};

export function ElementProvider({
  children,
  onHeadContent,
}: {
  children?: ReactNode;
  onHeadContent?: (node: ReactNode) => void;
}) {
  const [targets, setTargets] = useState<Record<string, HTMLElement | null>>(
    {},
  );

  const register = useCallback((name: string, node: HTMLElement | null) => {
    setTargets((prev) =>
      prev[name] === node ? prev : { ...prev, [name]: node },
    );
  }, []);

  const setHeadContent = useCallback(
    (node: ReactNode) => onHeadContent?.(node),
    [onHeadContent],
  );

  return (
    <Context.Provider value={{ targets, register, setHeadContent }}>
      {children}
    </Context.Provider>
  );
}

export function ElementPlace({ name }: { name: string }) {
  // Depend on `register` itself (stable — useCallback(..., []) in
  // ElementProvider), not the whole context object, which is a fresh
  // literal every ElementProvider render. Depending on the object made
  // setRef's identity change on every render, which makes React detach and
  // reattach the ref (register(name, null) then register(name, node)) on
  // every render, which changes `targets` state, which re-renders
  // ElementProvider — an infinite loop the moment an ElementPlace target
  // actually mounts.
  const register = useContext(Context)?.register;
  const setRef = useCallback(
    (node: HTMLDivElement | null) => register?.(name, node),
    [register, name],
  );

  if (name in RESERVED_TARGETS) return null;

  return <div id={targetId(name)} ref={setRef} />;
}

export function Portal({
  name,
  children,
}: {
  name: string;
  children: ReactNode;
}) {
  const registry = useContext(Context);
  const isServer = typeof document === "undefined";

  useIsomorphicLayoutEffect(() => {
    if (name !== "head") return;
    // Drop the markup renderHeadForSSR baked into the initial HTML now that
    // the portal below is about to render the same content into document.head.
    // Runs before paint (useLayoutEffect), so the duplicate is never visible.
    document.head
      .querySelectorAll(`[${SSR_HEAD_MARKER}]`)
      .forEach((el) => el.remove());
  }, [name]);

  if (name === "head" && isServer) {
    registry?.setHeadContent(children);
    return null;
  }

  const target =
    RESERVED_TARGETS[name]?.() ??
    registry?.targets[name] ??
    (typeof document !== "undefined"
      ? document.getElementById(targetId(name))
      : null);

  if (!target) return null;

  return createPortal(children, target);
}
