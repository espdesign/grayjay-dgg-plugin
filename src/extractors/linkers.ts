import { BROWSER_USER_AGENT, LINKERS_BOOTSTRAP_URL, throwScriptError } from "../config";
import type { BigscreenItem } from "../dgg";
import type { ExtractedStream, StreamExtractor } from "./types";

interface LinkersBootstrapResponse {
  channel?: {
    id?: string;
    name?: string;
    slug?: string;
    title?: string;
    description?: string;
    state?: string;
    viewerCount?: number;
    playback?: {
      url?: string | null;
      protocol?: string;
      latencyMode?: string;
      generationId?: string;
    } | null;
  } | null;
}

function getLinkersHeaders(): Record<string, string> {
  return {
    Accept: "application/json",
    "User-Agent": BROWSER_USER_AGENT,
    Referer: "https://linkers.ooo/",
    Origin: "https://linkers.ooo",
  };
}

export const linkersExtractor: StreamExtractor = {
  platform: "linkers",

  extract(id: string, item?: BigscreenItem): ExtractedStream {
    const slug = id.trim().replace(/^@/, "");
    if (!slug) {
      throwScriptError("Missing Linkers channel name.");
    }

    const url = `${LINKERS_BOOTSTRAP_URL}?channel=${encodeURIComponent(slug)}`;
    const response = http.GET(url, getLinkersHeaders(), false);

    if (!response.isOk) {
      if (response.code === 404) {
        throwScriptError(`Linkers channel "${slug}" was not found.`);
      }
      throwScriptError(`Failed to fetch Linkers channel "${slug}" (HTTP ${response.code}).`);
    }

    let data: LinkersBootstrapResponse;
    try {
      data = JSON.parse(response.body) as LinkersBootstrapResponse;
    } catch {
      throwScriptError(`Linkers channel "${slug}" returned invalid JSON.`);
    }

    const channel = data?.channel;
    if (!channel || typeof channel !== "object") {
      throwScriptError(`Linkers channel "${slug}" was not found.`);
    }

    const playbackUrl = typeof channel.playback?.url === "string" ? channel.playback.url.trim() : "";
    const state = (typeof channel.state === "string" && channel.state.trim() ? channel.state.trim() : "offline").toLowerCase();

    if (!playbackUrl) {
      if (state === "starting" || state === "reconnecting") {
        throwScriptError(`Linkers channel "${slug}" is currently ${state}. Try again in a moment.`);
      }
      throwScriptError(`Linkers channel "${slug}" is currently offline.`);
    }

    const authorName =
      (typeof channel.name === "string" && channel.name.trim()) ||
      item?.channelName ||
      slug;
    const title =
      (typeof channel.title === "string" && channel.title.trim()) ||
      item?.title ||
      `${authorName} on Linkers`;
    const descriptionParts = [title];
    if (typeof channel.description === "string" && channel.description.trim()) {
      descriptionParts.push(channel.description.trim());
    }

    return {
      title,
      authorName,
      thumbnailUrl: item?.thumbnailUrl,
      description: descriptionParts.join("\n\n"),
      isLive: true,
      viewCount:
        typeof channel.viewerCount === "number" && Number.isFinite(channel.viewerCount) && channel.viewerCount >= 0
          ? Math.floor(channel.viewerCount)
          : item?.viewers ?? 0,
      duration: 0,
      hlsUrl: playbackUrl,
      headers: {
        Referer: "https://linkers.ooo/",
        Origin: "https://linkers.ooo",
      },
    };
  },
};
