export const PLATFORM_NAME = "Destiny.gg Bigscreen";
export const PLUGIN_VERSION = "0.1.5";
export const DEFAULT_PLUGIN_ID = "b6d9f12c-84a3-4e2e-9d1a-5f20c3e7a489";

export const DGG_BASE_URL = "https://www.destiny.gg";
export const DGG_BIGSCREEN_URL = "https://www.destiny.gg/bigscreen";
export const DGG_STREAM_INFO_URL = "https://www.destiny.gg/api/info/stream";
export const DGG_EMBED_CHAT_URL = "https://www.destiny.gg/embed/chat";
export const DGG_LIVE_WS_URL = "wss://live.destiny.gg";
export const VYNEER_EMBEDS_URL = "https://vyneer.me/tools/embeds?t=30";
export const LINKERS_BOOTSTRAP_URL = "https://linkers.ooo/streaming/api/v1/bootstrap";

export const DEFAULT_ICON_URL = "https://www.destiny.gg/favicon-192x192.png";
export const DEFAULT_PLUGIN_ICON_URL =
  typeof __DEFAULT_PLUGIN_ICON_URL__ === "string"
    ? __DEFAULT_PLUGIN_ICON_URL__
    : "https://espdesign.github.io/grayjay-dgg-plugin/icon.png";
export const PLUGIN_ICON_VERSION =
  typeof __PLUGIN_ICON_VERSION__ === "string" ? __PLUGIN_ICON_VERSION__ : "";
export const DEFAULT_PLATFORM_ICONS_BASE_URL =
  typeof __DEFAULT_PLATFORM_ICONS_BASE_URL__ === "string"
    ? __DEFAULT_PLATFORM_ICONS_BASE_URL__
    : "https://espdesign.github.io/grayjay-dgg-plugin/icons";
export const PLATFORM_ICON_FILES: Record<string, string> = {
  youtube: "youtube.png",
  kick: "kick.png",
  twitch: "twitch.png",
  linkers: "linkers.png",
  m3u8: "m3u8.png",
  rumble: "rumble.png",
};
export const DEFAULT_BANNER_URL = "https://www.destiny.gg/bigscreen";

export const SUPPORTED_PLATFORMS = ["youtube", "kick", "twitch", "linkers", "m3u8"] as const;
export type SupportedPlatform = (typeof SUPPORTED_PLATFORMS)[number];

export const DESTINY_PLATFORM_PRIORITY: Record<string, number> = {
  youtube: 0,
  kick: 1,
  twitch: 2,
  m3u8: 3,
  rumble: 4,
};

export const PLATFORM_DISPLAY_NAMES: Record<string, string> = {
  youtube: "YouTube",
  kick: "Kick",
  twitch: "Twitch",
  linkers: "Linkers",
  angelthump: "AngelThump",
  m3u8: "HLS",
  rumble: "Rumble",
  vimeo: "Vimeo",
  odysee: "Odysee",
  twitter: "X/Twitter",
  facebook: "Facebook",
  dailymotion: "Dailymotion",
};

export const DEFAULT_SETTINGS = {
  minChatters: 1,
  showCommunityEmbeds: true,
  showUnsupportedPlatforms: true,
};

export interface PluginSettings {
  minChatters: number;
  showCommunityEmbeds: boolean;
  showUnsupportedPlatforms: boolean;
}

export const TWITCH_GQL_URL = "https://gql.twitch.tv/gql";
export const TWITCH_CLIENT_ID = "kimne78kx3ncx6brgo4mv6wki5h1ko";
export const TWITCH_USHER_URL = "https://usher.ttvnw.net/api/channel/hls";

export const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export function safeLog(message: string): void {
  try {
    if (typeof log === "function") {
      log(`[DGG] ${message}`);
    } else if (typeof bridge !== "undefined" && typeof bridge?.log === "function") {
      bridge.log(`[DGG] ${message}`);
    }
  } catch {
    // Ignore logging failures in constrained runtimes.
  }
}

export function throwScriptError(message: string): never {
  if (typeof ScriptException === "function") {
    throw new ScriptException(message);
  }
  throw new Error(message);
}

export function parseBooleanSetting(value: unknown, fallback: boolean): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    const lower = value.trim().toLowerCase();
    if (lower === "true" || lower === "1" || lower === "yes") return true;
    if (lower === "false" || lower === "0" || lower === "no") return false;
  }
  if (typeof value === "number") return value !== 0;
  return fallback;
}

export function parseIntegerSetting(value: unknown, fallback: number, min = 0): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.max(min, Math.floor(value));
  }
  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Number.parseInt(value.trim(), 10);
    if (Number.isFinite(parsed)) {
      return Math.max(min, parsed);
    }
  }
  return fallback;
}

export function parseSettings(raw?: Record<string, unknown>): PluginSettings {
  return {
    minChatters: parseIntegerSetting(raw?.minChatters, DEFAULT_SETTINGS.minChatters, 0),
    showCommunityEmbeds: parseBooleanSetting(
      raw?.showCommunityEmbeds,
      DEFAULT_SETTINGS.showCommunityEmbeds
    ),
    showUnsupportedPlatforms: parseBooleanSetting(
      raw?.showUnsupportedPlatforms,
      DEFAULT_SETTINGS.showUnsupportedPlatforms
    ),
  };
}
