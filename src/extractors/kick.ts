import { BROWSER_USER_AGENT, safeLog, throwScriptError } from "../config";
import type { BigscreenItem } from "../dgg";
import type { ExtractedStream, StreamExtractor } from "./types";

interface KickChannelResponse {
  slug?: string;
  playback_url?: string | null;
  user?: {
    username?: string;
    profile_pic?: string;
    bio?: string;
  };
  livestream?: {
    is_live?: boolean;
    session_title?: string;
    viewer_count?: number;
    thumbnail?: { url?: string } | string | null;
    categories?: Array<{ name?: string }>;
  } | null;
}

function getKickHeaders(): Record<string, string> {
  return {
    Accept: "application/json",
    "User-Agent": BROWSER_USER_AGENT,
    Referer: "https://kick.com/",
    Origin: "https://kick.com",
  };
}

function parseKickThumbnail(thumbnail?: { url?: string } | string | null): string | undefined {
  if (!thumbnail) return undefined;
  if (typeof thumbnail === "string") return thumbnail.trim() || undefined;
  if (typeof thumbnail.url === "string") return thumbnail.url.trim() || undefined;
  return undefined;
}

export const kickExtractor: StreamExtractor = {
  platform: "kick",

  extract(id: string, item?: BigscreenItem): ExtractedStream {
    const slug = id.trim().replace(/^@/, "");
    if (!slug) {
      throwScriptError("Missing Kick channel name.");
    }

    const endpoints = [
      `https://kick.com/api/v2/channels/${encodeURIComponent(slug)}`,
      `https://kick.com/api/v1/channels/${encodeURIComponent(slug)}`,
    ];

    let lastStatus = 0;
    let data: KickChannelResponse | null = null;

    for (const url of endpoints) {
      const response = http.GET(url, getKickHeaders(), false);
      lastStatus = response.code;

      if (!response.isOk) {
        safeLog(`Kick API returned HTTP ${response.code} for ${url}`);
        if (response.code === 404) {
          throwScriptError(`Kick channel "${slug}" was not found.`);
        }
        continue;
      }

      try {
        data = JSON.parse(response.body) as KickChannelResponse;
        break;
      } catch {
        safeLog(`Kick API returned non-JSON response for ${url}`);
      }
    }

    if (!data) {
      if (lastStatus === 403 || lastStatus === 429 || lastStatus === 503) {
        throwScriptError(
          `Kick blocked the request for "${slug}" (HTTP ${lastStatus}, likely Cloudflare protection).`
        );
      }
      throwScriptError(`Failed to fetch Kick channel "${slug}" (HTTP ${lastStatus || "error"}).`);
    }

    const playbackUrl = typeof data.playback_url === "string" ? data.playback_url.trim() : "";
    const isLive = Boolean(data.livestream?.is_live ?? (data.livestream !== null && playbackUrl));

    if (!playbackUrl || !isLive) {
      throwScriptError(`Kick channel "${slug}" is currently offline.`);
    }

    const authorName = data.user?.username || item?.channelName || slug;
    const categoryName = data.livestream?.categories?.[0]?.name;
    const title =
      data.livestream?.session_title ||
      item?.title ||
      `${authorName} on Kick`;
    const descriptionParts = [title];
    if (categoryName) descriptionParts.push(`Category: ${categoryName}`);
    if (data.user?.bio) descriptionParts.push(data.user.bio);

    return {
      title,
      authorName,
      authorAvatar: data.user?.profile_pic || undefined,
      thumbnailUrl: parseKickThumbnail(data.livestream?.thumbnail) || item?.thumbnailUrl,
      description: descriptionParts.join("\n\n"),
      isLive: true,
      viewCount: data.livestream?.viewer_count ?? item?.viewers ?? 0,
      duration: 0,
      hlsUrl: playbackUrl,
      headers: {
        Referer: "https://kick.com/",
        Origin: "https://kick.com",
      },
    };
  },
};
