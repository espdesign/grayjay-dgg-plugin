import { DGG_BASE_URL, DGG_LIVE_WS_URL, safeLog } from "./config";
import type { HttpSocket } from "./types/grayjay";
import { normalizePlatform } from "./url";

export interface WatchingTarget {
  platform: string;
  id: string;
}

export interface WatchingReporter {
  report(platform: string, id: string): void;
  clear(): void;
}

function isSocketOpen(ws: HttpSocket, fallbackOpen: boolean): boolean {
  const prop = ws.isOpen;
  if (typeof prop === "function") return Boolean(prop.call(ws));
  if (typeof prop === "boolean") return prop;
  return fallbackOpen;
}

export function createWatchingReporter(): WatchingReporter {
  let socket: HttpSocket | null = null;
  let connecting = false;
  let opened = false;
  let authenticated = false;
  let current: WatchingTarget | null = null;

  function resetState(): void {
    socket = null;
    connecting = false;
    opened = false;
    authenticated = false;
  }

  function sendWatching(target: WatchingTarget | null): void {
    if (!socket || !authenticated) return;
    try {
      if (!isSocketOpen(socket, opened)) {
        resetState();
        return;
      }
      socket.send(JSON.stringify({ type: "watching", data: target }));
      if (target) {
        safeLog(`Synced watching status: ${target.platform}/${target.id}`);
      } else {
        safeLog("Cleared watching status.");
      }
    } catch (err) {
      safeLog(`Failed to send watching status: ${err instanceof Error ? err.message : String(err)}`);
      resetState();
    }
  }

  function ensureConnected(): void {
    if (socket || connecting) return;
    if (typeof http?.socket !== "function") return;

    connecting = true;
    try {
      const ws = http.socket(DGG_LIVE_WS_URL, { Origin: DGG_BASE_URL }, true);
      socket = ws;
      ws.connect({
        open() {
          connecting = false;
          opened = true;
          safeLog("Connected to live.destiny.gg WebSocket.");
        },
        message(raw: string) {
          let parsed: { type?: unknown };
          try {
            parsed = JSON.parse(raw) as { type?: unknown };
          } catch {
            return;
          }
          if (parsed?.type === "me") {
            authenticated = true;
            safeLog("Authenticated on live.destiny.gg WebSocket.");
            if (current) {
              sendWatching(current);
            }
          }
        },
        closing() {
          resetState();
        },
        closed() {
          resetState();
        },
        failure(err: string) {
          safeLog(`live.destiny.gg WebSocket error: ${err}`);
          resetState();
        },
      });
    } catch (err) {
      safeLog(
        `Could not open live.destiny.gg WebSocket: ${err instanceof Error ? err.message : String(err)}`
      );
      resetState();
    }
  }

  return {
    report(platform: string, id: string): void {
      const normalizedPlatform = normalizePlatform(platform);
      const trimmedId = id.trim();
      if (!normalizedPlatform || !trimmedId) return;

      current = { platform: normalizedPlatform, id: trimmedId };

      if (typeof http?.socket !== "function") return;

      if (socket && authenticated) {
        try {
          if (isSocketOpen(socket, opened)) {
            sendWatching(current);
            return;
          }
        } catch {
          resetState();
        }
        resetState();
      }

      if (!socket && !connecting) {
        ensureConnected();
      }
    },

    clear(): void {
      current = null;
      const activeSocket = socket;
      if (activeSocket) {
        if (authenticated) {
          sendWatching(null);
        }
        try {
          activeSocket.close();
        } catch {
          // Ignore close errors.
        }
      }
      resetState();
    },
  };
}
