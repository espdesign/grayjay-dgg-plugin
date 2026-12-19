import { throwScriptError } from "../config";
import type { BigscreenItem } from "../dgg";
import type { ExtractedStream, StreamExtractor } from "./types";

function decodeIfEncoded(value: string): string {
  if (/^https?%3A%2F%2F/i.test(value)) {
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }
  return value;
}

export const hlsExtractor: StreamExtractor = {
  platform: "m3u8",

  extract(id: string, item?: BigscreenItem): ExtractedStream {
    const streamUrl = decodeIfEncoded(id.trim());
    if (!/^https?:\/\/\S+$/i.test(streamUrl)) {
      throwScriptError(`Invalid HLS stream URL: "${id}". Expected an http:// or https:// URL.`);
    }

    let hostname = "HLS Stream";
    const hostMatch = /^https?:\/\/([^/?#]+)/i.exec(streamUrl);
    if (hostMatch?.[1]) {
      hostname = hostMatch[1];
    }

    return {
      title: item?.title || `HLS Stream (${hostname})`,
      authorName: item?.channelName || hostname,
      thumbnailUrl: item?.thumbnailUrl,
      description: `Direct HLS stream: ${streamUrl}`,
      isLive: true,
      viewCount: item?.viewers ?? item?.dggChatters ?? 0,
      duration: 0,
      hlsUrl: streamUrl,
    };
  },
};
