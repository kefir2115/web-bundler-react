import { upgradeWebSocket } from "hono/bun";
import type { FileWatcher } from "./watcher";
import type { WSContext } from "hono/ws";
import { config } from "@constants/values";

// Split out from getWebSocket so the handler logic is directly unit-testable
// without going through a real Bun WebSocket upgrade.
export function createSocketHandlers(watcher: FileWatcher, sockets: Set<WSContext>) {
  return {
    onOpen: (_ev: Event, ws: WSContext) => {
      sockets.add(ws);
      watcher.watchForFileChanges(({ extension }) => {
        setTimeout(() => {
          for (const socket of sockets) sendPacket(socket, `update-${extension}`, {});
        }, config.dev.hmr.debounceMs);
      });
    },
    onMessage: (_ev: MessageEvent, _ws: WSContext) => {},
    onClose: (_ev: CloseEvent, ws: WSContext) => {
      sockets.delete(ws);
      if (sockets.size === 0) watcher.stopWatching();
    },
  };
}

export function getWebSocket(watcher: FileWatcher) {
  const sockets = new Set<WSContext>();

  return upgradeWebSocket(() => createSocketHandlers(watcher, sockets));
}

function sendPacket(
  ws: WSContext,
  type: string,
  payload: Record<string, unknown>,
) {
  ws.send(JSON.stringify({ type, payload }));
}
