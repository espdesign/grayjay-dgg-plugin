import { throwScriptError } from "../config";
import type { BigscreenItem } from "../dgg";
import { buildBigscreenUrl, getPlatformDisplayName, normalizePlatform } from "../url";
import { hlsExtractor } from "./hls";
import { kickExtractor } from "./kick";
import { linkersExtractor } from "./linkers";
import { twitchExtractor } from "./twitch";
import type { ExtractedStream, StreamExtractor } from "./types";
import { youtubeExtractor } from "./youtube";

const EXTRACTOR_REGISTRY: Record<string, StreamExtractor> = {
  youtube: youtubeExtractor,
  kick: kickExtractor,
  twitch: twitchExtractor,
  linkers: linkersExtractor,
  m3u8: hlsExtractor,
};

export function getExtractor(platform: string): StreamExtractor | undefined {
  return EXTRACTOR_REGISTRY[normalizePlatform(platform)];
}

export function extractEmbedStream(
  platform: string,
  id: string,
  item?: BigscreenItem
): ExtractedStream {
  const normalized = normalizePlatform(platform);
  const extractor = EXTRACTOR_REGISTRY[normalized];

  if (!extractor) {
    const label = getPlatformDisplayName(normalized);
    const webUrl = buildBigscreenUrl(normalized, id);
    throwScriptError(
      `Platform "${label}" is not supported yet. Open it on the web: ${webUrl}`
    );
  }

  return extractor.extract(id, item);
}

export type { ExtractedStream, ExtractedVideoFormat, StreamExtractor } from "./types";
