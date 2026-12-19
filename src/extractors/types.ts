import type { BigscreenItem } from "../dgg";

export interface ExtractedVideoFormat {
  url: string;
  name?: string;
  width?: number;
  height?: number;
  container?: string;
  codec?: string;
  bitrate?: number;
  duration?: number;
}

export interface ExtractedStream {
  title: string;
  authorName: string;
  authorAvatar?: string;
  thumbnailUrl?: string;
  description: string;
  isLive: boolean;
  viewCount: number;
  duration: number;
  hlsUrl?: string;
  dashUrl?: string;
  videoSources?: ExtractedVideoFormat[];
  headers?: Record<string, string>;
}

export interface StreamExtractor {
  platform: string;
  extract(id: string, item?: BigscreenItem): ExtractedStream;
}
