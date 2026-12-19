import { DGG_BASE_URL, DGG_LIVE_WS_URL, safeLog } from "./config";
import { type BigscreenItem, parseDestinyStreamInfo, parseDggLiveEmbeds } from "./dgg";
import type { HttpSocket, SocketHandlers } from "./types/grayjay";
import { normalizePlatform } from "./url";

export interface WatchingTarget {
  platform: string;
  id: string;
}

export interface WatchingReporter {
  connect(): void;
  getLiveEmbeds(): BigscreenItem[] | null;
  getLiveDestinyStreams(): BigscreenItem[] | null;
  report(platform: string, id: string): void;
  clear(): void;
}

const LIVE_CACHE_TTL_MS = 120_000;

function isSocketOpen(ws: HttpSocket, fallbackOpen: boolean): boolean {
  const prop = ws.isOpen;
  if (typeof prop === "function") return Boolean(prop.call(ws));
  if (typeof prop === "boolean") return prop;
  return fallbackOpen;
}

export function createWatchingReporter(): WatchingReporter {
  let socket: HttpSocket | null = null;
  // Grayjay's PackageHttp.kt calls socketObj.setWeak() on the handlers object;
  // keep a strong reference while the socket is alive so V8 GC cannot drop callbacks.
  let activeHandlers: SocketHandlers | null = null;
  let connecting = false;
  let opened = false;
  let authenticated = false;
  let current: WatchingTarget | null = null;
  let liveEmbeds: BigscreenItem[] | null = null;
  let liveEmbedsUpdatedAt = 0;
  let liveDestinyStreams: BigscreenItem[] | null = null;
  let liveStreamInfoUpdatedAt = 0;

  function resetState(): void {
    socket = null;
    activeHandlers = null;
    connecting = false;
    opened = false;
    authenticated = false;
  }

  function isCacheFresh(updatedAt: number): boolean {
    if (socket || connecting) return true;
    return updatedAt > 0 && Date.now() - updatedAt < LIVE_CACHE_TTL_MS;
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
      const handlers: SocketHandlers = {
        open() {
          connecting = false;
          opened = true;
          safeLog("Connected to live.destiny.gg WebSocket.");
        },
        message(raw: string) {
          let parsed: { type?: unknown; data?: unknown };
          try {
            parsed = JSON.parse(raw) as { type?: unknown; data?: unknown };
          } catch {
            return;
          }
          if (parsed?.type === "me") {
            authenticated = true;
            safeLog("Authenticated on live.destiny.gg WebSocket.");
            if (current) {
              sendWatching(current);
            }
          } else if (parsed?.type === "dggApi:embeds") {
            liveEmbeds = parseDggLiveEmbeds(parsed.data);
            liveEmbedsUpdatedAt = Date.now();
          } else if (parsed?.type === "dggApi:streamInfo") {
            liveDestinyStreams = parseDestinyStreamInfo(parsed);
            liveStreamInfoUpdatedAt = Date.now();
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
      };
      socket = ws;
      activeHandlers = handlers;
      ws.connect(activeHandlers);
    } catch (err) {
      safeLog(
        `Could not open live.destiny.gg WebSocket: ${err instanceof Error ? err.message : String(err)}`
      );
      resetState();
    }
  }

  return {
    connect(): void {
      ensureConnected();
    },

    getLiveEmbeds(): BigscreenItem[] | null {
      if (liveEmbeds === null) return null;
      return isCacheFresh(liveEmbedsUpdatedAt) ? liveEmbeds : null;
    },

    getLiveDestinyStreams(): BigscreenItem[] | null {
      if (liveDestinyStreams === null) return null;
      return isCacheFresh(liveStreamInfoUpdatedAt) ? liveDestinyStreams : null;
    },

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
      liveEmbeds = null;
      liveEmbedsUpdatedAt = 0;
      liveDestinyStreams = null;
      liveStreamInfoUpdatedAt = 0;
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
