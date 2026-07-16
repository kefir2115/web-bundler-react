import { describe, test, expect, mock } from "bun:test";
import type { WSContext } from "hono/ws";
import type { FileWatcher } from "@utils/watcher";
import { createSocketHandlers } from "@utils/webSocket";

function fakeWatcher() {
  let callback: ((params: { extension?: string }) => void) | undefined;
  return {
    watchForFileChanges: mock((cb: (params: { extension?: string }) => void) => {
      callback = cb;
    }),
    stopWatching: mock(() => {}),
    trigger(params: { extension?: string }) {
      callback?.(params);
    },
  };
}

function fakeSocket(): WSContext {
  return { send: mock(() => {}) } as unknown as WSContext;
}

describe("createSocketHandlers", () => {
  test("onOpen adds the socket to the set and starts watching for changes", () => {
    const watcher = fakeWatcher();
    const sockets = new Set<WSContext>();
    const handlers = createSocketHandlers(watcher as unknown as FileWatcher, sockets);
    const ws = fakeSocket();

    handlers.onOpen(new Event("open"), ws);

    expect(sockets.has(ws)).toBe(true);
    expect(watcher.watchForFileChanges).toHaveBeenCalledTimes(1);
  });

  test("a file-change event broadcasts an update-<extension> packet to every open socket", async () => {
    const watcher = fakeWatcher();
    const sockets = new Set<WSContext>();
    const handlers = createSocketHandlers(watcher as unknown as FileWatcher, sockets);
    const wsA = fakeSocket();
    const wsB = fakeSocket();

    handlers.onOpen(new Event("open"), wsA);
    handlers.onOpen(new Event("open"), wsB);

    watcher.trigger({ extension: "scss" });
    await Bun.sleep(50); // debounceMs is 0 by default, but still a real setTimeout(0)

    expect(wsA.send).toHaveBeenCalledTimes(1);
    expect(wsB.send).toHaveBeenCalledTimes(1);
    const [payload] = (wsA.send as ReturnType<typeof mock>).mock.calls[0]!;
    expect(JSON.parse(payload as string)).toEqual({ type: "update-scss", payload: {} });
  });

  test("onClose removes the socket from the set", () => {
    const watcher = fakeWatcher();
    const sockets = new Set<WSContext>();
    const handlers = createSocketHandlers(watcher as unknown as FileWatcher, sockets);
    const ws = fakeSocket();

    handlers.onOpen(new Event("open"), ws);
    expect(sockets.has(ws)).toBe(true);

    handlers.onClose(new CloseEvent("close"), ws);
    expect(sockets.has(ws)).toBe(false);
  });

  test("onClose stops the watcher once the last socket disconnects", () => {
    const watcher = fakeWatcher();
    const sockets = new Set<WSContext>();
    const handlers = createSocketHandlers(watcher as unknown as FileWatcher, sockets);
    const wsA = fakeSocket();
    const wsB = fakeSocket();

    handlers.onOpen(new Event("open"), wsA);
    handlers.onOpen(new Event("open"), wsB);

    handlers.onClose(new CloseEvent("close"), wsA);
    expect(watcher.stopWatching).not.toHaveBeenCalled();

    handlers.onClose(new CloseEvent("close"), wsB);
    expect(watcher.stopWatching).toHaveBeenCalledTimes(1);
  });

  test("onMessage is a documented no-op and never throws", () => {
    const watcher = fakeWatcher();
    const sockets = new Set<WSContext>();
    const handlers = createSocketHandlers(watcher as unknown as FileWatcher, sockets);
    const ws = fakeSocket();

    expect(() =>
      handlers.onMessage(new MessageEvent("message", { data: "irrelevant" }), ws),
    ).not.toThrow();
  });

  test("a closed socket that never opened is a safe no-op delete (no crash)", () => {
    const watcher = fakeWatcher();
    const sockets = new Set<WSContext>();
    const handlers = createSocketHandlers(watcher as unknown as FileWatcher, sockets);
    const ws = fakeSocket();

    expect(() => handlers.onClose(new CloseEvent("close"), ws)).not.toThrow();
    // sockets was already empty, so stopWatching is still triggered
    // (size === 0 holds true whether or not this socket had been added).
    expect(watcher.stopWatching).toHaveBeenCalledTimes(1);
  });
});
