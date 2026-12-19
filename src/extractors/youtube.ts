import { BROWSER_USER_AGENT, safeLog, throwScriptError } from "../config";
import type { BigscreenItem } from "../dgg";
import type { ExtractedStream, ExtractedVideoFormat, StreamExtractor } from "./types";

const YOUTUBE_PLAYER_URL = "https://www.youtube.com/youtubei/v1/player?prettyPrint=false";
const VIDEO_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;

interface YouTubeClientConfig {
  name: string;
  clientId: string;
  clientVersion: string;
  client: Record<string, unknown>;
  userAgent: string;
}

const YOUTUBE_CLIENTS: YouTubeClientConfig[] = [
  {
    name: "ANDROID",
    clientId: "3",
    clientVersion: "20.10.38",
    userAgent: "com.google.android.youtube/20.10.38 (Linux; U; Android 15) gzip",
    client: {
      clientName: "ANDROID",
      clientVersion: "20.10.38",
      androidSdkVersion: 35,
      hl: "en",
      gl: "US",
    },
  },
  {
    name: "IOS",
    clientId: "5",
    clientVersion: "20.10.4",
    userAgent: "com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)",
    client: {
      clientName: "IOS",
      clientVersion: "20.10.4",
      deviceMake: "Apple",
      deviceModel: "iPhone16,2",
      osName: "iPhone",
      osVersion: "18.3.2.22D82",
      hl: "en",
      gl: "US",
    },
  },
  {
    name: "ANDROID_VR",
    clientId: "28",
    clientVersion: "1.60.19",
    userAgent:
      "com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip",
    client: {
      clientName: "ANDROID_VR",
      clientVersion: "1.60.19",
      deviceMake: "Oculus",
      deviceModel: "Quest 3",
      osName: "Android",
      osVersion: "12L",
      androidSdkVersion: 32,
      hl: "en",
      gl: "US",
    },
  },
];

interface YouTubeFormatEntry {
  url?: string;
  mimeType?: string;
  width?: number;
  height?: number;
  bitrate?: number;
  qualityLabel?: string;
  approxDurationMs?: string;
}

interface YouTubePlayerResponse {
  playabilityStatus?: {
    status?: string;
    reason?: string;
  };
  videoDetails?: {
    videoId?: string;
    title?: string;
    author?: string;
    lengthSeconds?: string;
    viewCount?: string;
    shortDescription?: string;
    isLive?: boolean;
    isLiveContent?: boolean;
    thumbnail?: {
      thumbnails?: Array<{ url?: string; width?: number; height?: number }>;
    };
  };
  streamingData?: {
    hlsManifestUrl?: string;
    dashManifestUrl?: string;
    formats?: YouTubeFormatEntry[];
    adaptiveFormats?: YouTubeFormatEntry[];
  };
}

function resolveYouTubeVideoId(idOrChannel: string): string {
  const cleaned = idOrChannel.trim();
  if (VIDEO_ID_REGEX.test(cleaned)) {
    return cleaned;
  }

  // Handle full YouTube watch/live/youtu.be URLs if passed in.
  const watchMatch = /[?&]v=([A-Za-z0-9_-]{11})/.exec(cleaned);
  if (watchMatch) return watchMatch[1];
  const shortMatch = /youtu\.be\/([A-Za-z0-9_-]{11})/.exec(cleaned);
  if (shortMatch) return shortMatch[1];
  const liveMatch = /youtube\.com\/live\/([A-Za-z0-9_-]{11})/.exec(cleaned);
  if (liveMatch) return liveMatch[1];

  // Otherwise treat as a channel handle / ID and look up /live canonical URL.
  const livePageUrl = cleaned.startsWith("@")
    ? `https://www.youtube.com/${cleaned}/live`
    : cleaned.startsWith("UC")
      ? `https://www.youtube.com/channel/${cleaned}/live`
      : `https://www.youtube.com/@${cleaned}/live`;

  const response = http.GET(
    livePageUrl,
    {
      "User-Agent": BROWSER_USER_AGENT,
      "Accept-Language": "en-US,en;q=0.9",
    },
    false
  );

  if (!response.isOk) {
    throwScriptError(`Failed to resolve YouTube live stream for "${cleaned}" (HTTP ${response.code}).`);
  }

  const canonicalMatch =
    /<link[^>]+rel=["']canonical["'][^>]+href=["']https?:\/\/(?:www\.)?youtube\.com\/watch\?v=([A-Za-z0-9_-]{11})["']/i.exec(
      response.body
    ) ||
    /"videoId":"([A-Za-z0-9_-]{11})"/.exec(response.body);

  if (!canonicalMatch) {
    throwScriptError(`YouTube channel "${cleaned}" does not appear to be live right now.`);
  }

  return canonicalMatch[1];
}

function parseMimeType(mimeType?: string): { container?: string; codec?: string } {
  if (!mimeType) return {};
  const [containerPart, rest] = mimeType.split(";");
  const container = containerPart?.trim() || undefined;
  const codecsMatch = rest ? /codecs="([^"]+)"/.exec(rest) : null;
  return {
    container,
    codec: codecsMatch?.[1],
  };
}

function pickBestThumbnail(
  thumbnails?: Array<{ url?: string; width?: number }>,
  videoId?: string
): string | undefined {
  if (thumbnails && thumbnails.length > 0) {
    const sorted = [...thumbnails]
      .filter((t) => typeof t.url === "string" && t.url.length > 0)
      .sort((a, b) => (b.width ?? 0) - (a.width ?? 0));
    if (sorted[0]?.url) return sorted[0].url;
  }
  return videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : undefined;
}

export const youtubeExtractor: StreamExtractor = {
  platform: "youtube",

  extract(id: string, item?: BigscreenItem): ExtractedStream {
    const videoId = resolveYouTubeVideoId(id);
    let lastReason = "No playable stream URLs returned.";

    for (const clientCfg of YOUTUBE_CLIENTS) {
      const payload = JSON.stringify({
        context: { client: clientCfg.client },
        videoId,
        contentCheckOk: true,
        racyCheckOk: true,
      });

      const response = http.POST(
        YOUTUBE_PLAYER_URL,
        payload,
        {
          "Content-Type": "application/json",
          "User-Agent": clientCfg.userAgent,
          "X-YouTube-Client-Name": clientCfg.clientId,
          "X-YouTube-Client-Version": clientCfg.clientVersion,
        },
        false
      );

      if (!response.isOk) {
        lastReason = `HTTP ${response.code} from YouTube (${clientCfg.name})`;
        safeLog(`YouTube player request failed: ${lastReason}`);
        continue;
      }

      let data: YouTubePlayerResponse;
      try {
        data = JSON.parse(response.body) as YouTubePlayerResponse;
      } catch {
        lastReason = `Invalid JSON from YouTube (${clientCfg.name})`;
        continue;
      }

      const status = data.playabilityStatus?.status;
      const streamingData = data.streamingData;
      const hlsUrl = streamingData?.hlsManifestUrl;
      const dashUrl = streamingData?.dashManifestUrl;

      const mapFormat = (f: YouTubeFormatEntry & { url: string }): ExtractedVideoFormat => {
        const { container, codec } = parseMimeType(f.mimeType);
        const duration =
          typeof f.approxDurationMs === "string"
            ? Math.floor(Number.parseInt(f.approxDurationMs, 10) / 1000)
            : undefined;
        return {
          url: f.url,
          name: f.qualityLabel || (f.height ? `${f.height}p` : "Video"),
          width: f.width,
          height: f.height,
          container,
          codec,
          bitrate: f.bitrate,
          duration: Number.isFinite(duration) ? duration : undefined,
        };
      };

      let formats: ExtractedVideoFormat[] = (streamingData?.formats ?? [])
        .filter((f): f is YouTubeFormatEntry & { url: string } => typeof f.url === "string" && f.url.length > 0)
        .map(mapFormat);

      if (!hlsUrl && !dashUrl && formats.length === 0) {
        formats = (streamingData?.adaptiveFormats ?? [])
          .filter(
            (f): f is YouTubeFormatEntry & { url: string } =>
              typeof f.url === "string" &&
              f.url.length > 0 &&
              typeof f.mimeType === "string" &&
              f.mimeType.startsWith("video/")
          )
          .map(mapFormat);
      }

      if (!hlsUrl && !dashUrl && formats.length === 0) {
        lastReason = data.playabilityStatus?.reason || `Playability status: ${status || "unknown"}`;
        safeLog(`YouTube client ${clientCfg.name} unusable for ${videoId}: ${lastReason}`);
        continue;
      }

      const details = data.videoDetails;
      const isLive = Boolean(
        details?.isLive || ((hlsUrl || dashUrl) && Number(details?.lengthSeconds ?? 0) === 0)
      );
      const viewCount = Number.parseInt(details?.viewCount ?? "", 10);
      const duration = Number.parseInt(details?.lengthSeconds ?? "", 10);

      return {
        title: details?.title || item?.title || `YouTube (${videoId})`,
        authorName: details?.author || item?.channelName || "YouTube",
        thumbnailUrl: pickBestThumbnail(details?.thumbnail?.thumbnails, videoId) || item?.thumbnailUrl,
        description: details?.shortDescription || "",
        isLive,
        viewCount: Number.isFinite(viewCount) ? viewCount : item?.viewers ?? 0,
        duration: isLive ? 0 : Number.isFinite(duration) ? duration : 0,
        hlsUrl: hlsUrl || undefined,
        dashUrl: dashUrl || undefined,
        videoSources: formats.length > 0 ? formats : undefined,
      };
    }

    throwScriptError(`Could not extract YouTube stream "${videoId}": ${lastReason}`);
  },
};
