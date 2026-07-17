import { describe, test, expect, afterEach } from "bun:test";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ElementProvider, ElementPlace, Portal } from "@components/providers/ElementProvider";

// DOM is registered process-wide via --preload for this invocation (see
// tests/dom-preload.ts and the "test:dom" script) — no per-file
// register/unregister, since multiple *.client.test.tsx files each doing
// their own beforeAll/afterAll while running in the same process caused a
// real "multiple renderers concurrently rendering the same context
// provider" warning (confirmed).
let root: Root | undefined;
let container: HTMLDivElement | undefined;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  document.head.innerHTML = "";
  root = undefined;
  container = undefined;
});

function mount(tree: React.ReactNode) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root!.render(tree));
}

describe("Portal (client, happy-dom)", () => {
  test("name=\"head\" portals its children into document.head", () => {
    mount(
      <ElementProvider>
        <Portal name="head">
          <title>Client Title</title>
        </Portal>
      </ElementProvider>,
    );
    expect(document.head.querySelector("title")?.textContent).toBe("Client Title");
  });

  test("does not manually remove a pre-existing SSR-marked title (React 19 owns deduping that itself)", () => {
    // Portal used to manually .remove() every [data-ssr-head] element from
    // document.head in a useLayoutEffect, assuming the client's own
    // portaled content would otherwise duplicate it. That assumption was
    // wrong for React 19 specifically (its built-in Document Metadata
    // support already dedupes/adopts <title>/<meta>/<link> during
    // hydration, confirmed live in a real browser) and the manual removal
    // was actively harmful: it detached a DOM node a live fiber still
    // considered its own stateNode, crashing the next unmount trying to
    // clean it up (real repro: `commitDeletionEffectsOnFiber` calling
    // `.parentNode.removeChild` on a node whose parentNode was already
    // null). happy-dom doesn't replicate React 19's real hydration-time
    // resource adoption, so this can only assert the mechanical half of the
    // fix — the cleanup effect is gone — not the crash itself.
    const stale = document.createElement("title");
    stale.textContent = "stale ssr title";
    stale.setAttribute("data-ssr-head", "true");
    document.head.appendChild(stale);

    mount(
      <ElementProvider>
        <Portal name="head">
          <title>fresh title</title>
        </Portal>
      </ElementProvider>,
    );

    expect(document.head.querySelector("[data-ssr-head]")).not.toBeNull();
  });

  test("a custom named target: ElementPlace + Portal round trip", () => {
    mount(
      <ElementProvider>
        <ElementPlace name="sidebar" />
        <Portal name="sidebar">
          <span data-testid="sidebar-content">hi</span>
        </Portal>
      </ElementProvider>,
    );

    const placeDiv = container!.querySelector("#element-place-sidebar");
    expect(placeDiv).not.toBeNull();
    expect(placeDiv!.querySelector('[data-testid="sidebar-content"]')?.textContent).toBe("hi");
  });

  test("Portal renders nothing when its target name has no matching ElementPlace anywhere", () => {
    mount(
      <ElementProvider>
        <Portal name="nowhere">orphaned content</Portal>
      </ElementProvider>,
    );
    expect(container!.textContent).toBe("");
  });

  test("falls back to a pre-existing DOM node (getElementById) when no ElementPlace is in the same tree", () => {
    // Simulates SSR: the marker div already exists in the DOM (as if from
    // server-rendered HTML) before React's ElementPlace ref ever registers it.
    const preExisting = document.createElement("div");
    preExisting.id = "element-place-external";
    document.body.appendChild(preExisting);

    mount(
      <ElementProvider>
        <Portal name="external">external content</Portal>
      </ElementProvider>,
    );

    expect(preExisting.textContent).toBe("external content");
    preExisting.remove();
  });

  test("re-rendering with the same ElementPlace ref does not throw or duplicate content", () => {
    function Tree({ label }: { label: string }) {
      return (
        <ElementProvider>
          <ElementPlace name="sidebar" />
          <Portal name="sidebar">{label}</Portal>
        </ElementProvider>
      );
    }
    mount(<Tree label="first" />);
    act(() => root!.render(<Tree label="second" />));

    const placeDiv = container!.querySelector("#element-place-sidebar");
    expect(placeDiv!.textContent).toBe("second");
  });

  test("unmounting removes portaled content from its target", () => {
    mount(
      <ElementProvider>
        <Portal name="head">
          <title>will be removed</title>
        </Portal>
      </ElementProvider>,
    );
    expect(document.head.querySelector("title")).not.toBeNull();

    act(() => root!.unmount());
    expect(document.head.querySelector("title")).toBeNull();
  });
});

describe("ElementPlace (client, happy-dom)", () => {
  test("a reserved name (\"head\") never renders a marker div, even client-side", () => {
    mount(
      <ElementProvider>
        <ElementPlace name="head" />
      </ElementProvider>,
    );
    expect(container!.querySelector("#element-place-head")).toBeNull();
  });
});
