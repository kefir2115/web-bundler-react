(function () {
  const ws = new WebSocket(`ws://${window.location.host}/ws`);

  // Major React version this fiber-walking state-restore logic was last
  // manually confirmed to work against. Bump after re-verifying on upgrade —
  // React's internal fiber/hook shape (__reactContainer$*,
  // memoizedState.queue.dispatch) is undocumented and can change silently.
  const VERIFIED_REACT_VERSION = "19";

  function checkReactVersion(actualVersion) {
    if (!actualVersion) return;
    const actualMajor = actualVersion.split(".")[0];
    if (actualMajor === VERIFIED_REACT_VERSION) return;

    console.warn(
      `[DevServer] HMR state-restore was verified against React ${VERIFIED_REACT_VERSION}.x, ` +
        `detected React ${actualVersion}. It relies on undocumented React internals, so ` +
        "automatic state preservation across reloads may silently stop working.",
    );
  }

  // --- 1. WYKORZYSTANIE HOOKA DEVTOOLS DO PORYWANIA I ZAPISU STANU ---

  // useEffect/useLayoutEffect hooks store an Effect object (with a `create`
  // field) in memoizedState instead of plain state — skip those.
  function isEffectHook(hook) {
    return (
      hook.memoizedState &&
      typeof hook.memoizedState === "object" &&
      hook.memoizedState.hasOwnProperty("create")
    );
  }

  // The container's cached fiber reference goes stale after any re-render
  // (React swaps between two alternating fiber trees on every commit) — the
  // authoritative current tree always lives at rootFiber.stateNode.current.
  function getCurrentFiber(rootEl) {
    const fiberKey = Object.keys(rootEl).find((key) =>
      key.startsWith("__reactContainer$"),
    );
    if (!fiberKey) return null;

    const rootFiber = rootEl[fiberKey];
    return (rootFiber.stateNode && rootFiber.stateNode.current) || rootFiber;
  }

  function getReactStates() {
    const states = {};
    const rootEl = document.getElementById("root");
    if (!rootEl) return states;

    const fiber = getCurrentFiber(rootEl);
    if (!fiber) return states;

    function traverse(node) {
      if (!node) return;

      if (
        node.memoizedState &&
        node.elementType &&
        typeof node.elementType === "function"
      ) {
        const compName = node.elementType.name;
        if (compName) {
          let stateHook = node.memoizedState;
          const componentStates = [];

          while (stateHook) {
            if (!isEffectHook(stateHook)) {
              componentStates.push(stateHook.memoizedState);
            }
            stateHook = stateHook.next;
          }

          if (componentStates.length > 0) {
            states[compName] = componentStates;
          }
        }
      }
      traverse(node.child);
      traverse(node.sibling);
    }

    traverse(fiber);
    return states;
  }

  function restoreReactStates(savedStates) {
    const rootEl = document.getElementById("root");
    if (!rootEl) return false;

    const fiber = getCurrentFiber(rootEl);
    if (!fiber) return false;

    let restoredAny = false;

    function traverseAndRestore(node) {
      if (!node) return;

      if (
        node.memoizedState &&
        node.elementType &&
        typeof node.elementType === "function"
      ) {
        const compName = node.elementType.name;
        const saved = savedStates[compName];

        if (saved) {
          let stateHook = node.memoizedState;
          let i = 0;

          while (stateHook && i < saved.length) {
            // dispatch is the very function useState() returned to the
            // component — calling it runs a real update + re-render, so
            // the DOM (already painted by hydration) actually changes.
            if (!isEffectHook(stateHook) && stateHook.queue?.dispatch) {
              stateHook.queue.dispatch(saved[i]);
              restoredAny = true;
              i++;
            }
            stateHook = stateHook.next;
          }
        }
      }
      traverseAndRestore(node.child);
      traverseAndRestore(node.sibling);
    }

    traverseAndRestore(fiber);
    return restoredAny;
  }

  // Check on every hydration, not just when there's a saved state to
  // restore — the mismatch is relevant from the very first page load.
  window.addEventListener("app-hydrated", (event) => {
    checkReactVersion(event.detail?.reactVersion);
  });

  // Odczyt stanu po reloadzie
  const saved = sessionStorage.getItem("dev_react_states");
  if (saved) {
    sessionStorage.removeItem("dev_react_states");

    // Hide the SSR-rendered defaults (e.g. counter=0) so there's no flash
    // of stale content before the restored values land. Can't seed the
    // initial render with the saved values instead — that would itself be
    // a hydration mismatch, since the server rendered the defaults.
    const hideStyle = document.createElement("style");
    hideStyle.textContent = "#root{visibility:hidden}";
    document.head.appendChild(hideStyle);

    function reveal() {
      const rootEl = document.getElementById("root");
      if (rootEl) rootEl.style.visibility = "visible";
    }

    function doRestore() {
      try {
        const restored = restoreReactStates(JSON.parse(saved));
        if (restored) {
          console.log("⚡ [DevServer] Stan przywrócony za pomocą mostu React!");
        } else {
          console.warn("[DevServer] Nie znaleziono komponentów do przywrócenia stanu.");
        }
      } catch (e) {
        console.warn(
          "[DevServer] Nie udało się automatycznie przywrócić stanu:",
          e,
        );
      } finally {
        reveal();
      }
    }

    // client.tsx dispatches this from a useEffect, which React only runs
    // after the initial hydration has actually committed to the DOM —
    // a far more reliable signal than polling React's internal fiber shape.
    window.addEventListener("app-hydrated", doRestore, { once: true });
  }

  // --- 2. OBSŁUGA POŁĄCZENIA WEBSOCKET ---

  ws.onmessage = (event) => {
    const data = JSON.parse(event.data);

    if (data.type === "update-scss" || data.type === "update-css") {
      console.log("[DevServer] Przeładowuję CSS...");
      const link = document.querySelector('link[rel="stylesheet"]');
      if (link) {
        const url = new URL(link.href);
        url.searchParams.set("v", Date.now().toString());
        link.href = url.toString();
      }
    }

    if (data.type === "update-tsx" || data.type === "update-ts") {
      console.log("[DevServer] Wykryto zmianę w TSX. Zapisuję stan...");

      try {
        const currentStates = getReactStates();
        sessionStorage.setItem(
          "dev_react_states",
          JSON.stringify(currentStates),
        );
      } catch (e) {
        console.error("[DevServer] Błąd podczas zabezpieczania stanu:", e);
      }

      window.location.reload();
    }
  };

  ws.onclose = () => {
    console.log(
      "[DevServer] Połączenie zamknięte. Ponowne połączenie za 3s...",
    );
    setTimeout(() => window.location.reload(), 3000);
  };
})();
