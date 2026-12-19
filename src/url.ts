import {
  DGG_BIGSCREEN_URL,
  PLATFORM_DISPLAY_NAMES,
  SUPPORTED_PLATFORMS,
  type SupportedPlatform,
} from "./config";

export interface ParsedBigscreenUrl {
  isPrimaryDestiny: boolean;
  platform: string;
  id: string;
  rawPlatform?: string;
  canonicalUrl: string;
}

const BIGSCREEN_URL_REGEX = /^https?:\/\/(?:www\.)?destiny\.gg\/bigscreen\/?(?:#(.*))?$/i;
const DGG_CHANNEL_URL_REGEX = /^https?:\/\/(?:www\.)?destiny\.gg\/?(?:bigscreen\/?)?$/i;

export function normalizePlatform(raw: string): string {
  const cleaned = raw.trim().toLowerCase();
  switch (cleaned) {
    case "youtube":
    case "yt":
    case "youtube-live":
    case "youtube-vod":
      return "youtube";
    case "kick":
    case "kick-vod":
    case "kick-live":
      return "kick";
    case "twitch":
    case "twitch-vod":
    case "twitch-live":
      return "twitch";
    case "linkers":
      return "linkers";
    case "m3u8":
    case "hls":
      return "m3u8";
    case "x":
    case "twitter":
      return "twitter";
    default:
      return cleaned;
  }
}

export function isPlatformSupported(platform: string): platform is SupportedPlatform {
  const normalized = normalizePlatform(platform);
  return (SUPPORTED_PLATFORMS as readonly string[]).includes(normalized);
}

export function getPlatformDisplayName(platform: string): string {
  const normalized = normalizePlatform(platform);
  if (PLATFORM_DISPLAY_NAMES[normalized]) {
    return PLATFORM_DISPLAY_NAMES[normalized];
  }
  if (!normalized) return "Unknown";
  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}

export function buildBigscreenUrl(platform: string, id: string): string {
  const normalized = normalizePlatform(platform);
  const trimmedId = id.trim();
  if (!normalized || !trimmedId) {
    return DGG_BIGSCREEN_URL;
  }
  return `${DGG_BIGSCREEN_URL}#${normalized}/${trimmedId}`;
}

export function isBigscreenUrl(url: string): boolean {
  if (!url || typeof url !== "string") return false;
  return BIGSCREEN_URL_REGEX.test(url.trim());
}

export function isDggChannelUrl(url: string): boolean {
  if (!url || typeof url !== "string") return false;
  return DGG_CHANNEL_URL_REGEX.test(url.trim());
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function parseBigscreenHash(fragment: string): { platform: string; rawPlatform: string; id: string } | null {
  const cleaned = fragment.trim().replace(/^#+/, "").replace(/^\/+/, "");
  if (!cleaned) return null;

  const slashIdx = cleaned.indexOf("/");
  if (slashIdx === -1) {
    // Support direct HLS URLs placed straight after `#` (e.g. `#https://.../live.m3u8`).
    const decodedWhole = safeDecode(cleaned);
    if (/^https?:\/\//i.test(decodedWhole) && /\.m3u8(?:[?#]|$)/i.test(decodedWhole)) {
      return { platform: "m3u8", rawPlatform: "m3u8", id: decodedWhole };
    }
    return null;
  }

  const rawPlatform = cleaned.slice(0, slashIdx).trim();
  const rawId = cleaned.slice(slashIdx + 1).trim();
  if (!rawPlatform || !rawId) return null;

  const platform = normalizePlatform(rawPlatform);
  const id = platform === "m3u8" ? safeDecode(rawId) : safeDecode(rawId.replace(/^\/+/, ""));
  if (!id) return null;

  return { platform, rawPlatform: rawPlatform.toLowerCase(), id };
}

export function parseBigscreenUrl(url: string): ParsedBigscreenUrl | null {
  if (!url || typeof url !== "string") return null;
  const match = BIGSCREEN_URL_REGEX.exec(url.trim());
  if (!match) return null;

  const fragment = match[1] ?? "";
  if (!fragment.trim()) {
    return {
      isPrimaryDestiny: true,
      platform: "",
      id: "",
      canonicalUrl: DGG_BIGSCREEN_URL,
    };
  }

  const parsed = parseBigscreenHash(fragment);
  if (!parsed) return null;

  return {
    isPrimaryDestiny: false,
    platform: parsed.platform,
    rawPlatform: parsed.rawPlatform,
    id: parsed.id,
    canonicalUrl: buildBigscreenUrl(parsed.platform, parsed.id),
  };
}

export function extractEmbedRefFromLink(link: string): { platform: string; id: string } | null {
  if (!link || typeof link !== "string") return null;
  const trimmed = link.trim();
  if (!trimmed) return null;

  const bigscreen = parseBigscreenUrl(trimmed);
  if (bigscreen && !bigscreen.isPrimaryDestiny) {
    return { platform: bigscreen.platform, id: bigscreen.id };
  }

  const hashParsed = parseBigscreenHash(trimmed);
  if (hashParsed) {
    return { platform: hashParsed.platform, id: hashParsed.id };
  }

  return null;
}
