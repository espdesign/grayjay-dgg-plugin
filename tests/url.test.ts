import { describe, expect, it } from "vitest";
import {
  buildBigscreenUrl,
  extractEmbedRefFromLink,
  getPlatformDisplayName,
  isBigscreenUrl,
  isDggChannelUrl,
  isPlatformSupported,
  normalizePlatform,
  parseBigscreenUrl,
} from "../src/url";

describe("url helpers", () => {
  it("normalizes platform aliases", () => {
    expect(normalizePlatform("YT")).toBe("youtube");
    expect(normalizePlatform("youtube-live")).toBe("youtube");
    expect(normalizePlatform("kick-vod")).toBe("kick");
    expect(normalizePlatform("Twitch")).toBe("twitch");
    expect(normalizePlatform("hls")).toBe("m3u8");
    expect(normalizePlatform("X")).toBe("twitter");
    expect(normalizePlatform("Rumble")).toBe("rumble");
  });

  it("checks supported platforms accurately", () => {
    expect(isPlatformSupported("youtube")).toBe(true);
    expect(isPlatformSupported("kick")).toBe(true);
    expect(isPlatformSupported("twitch")).toBe(true);
    expect(isPlatformSupported("linkers")).toBe(true);
    expect(isPlatformSupported("m3u8")).toBe(true);
    expect(isPlatformSupported("hls")).toBe(true);
    expect(isPlatformSupported("rumble")).toBe(false);
    expect(isPlatformSupported("vimeo")).toBe(false);
  });

  it("returns display names", () => {
    expect(getPlatformDisplayName("youtube")).toBe("YouTube");
    expect(getPlatformDisplayName("m3u8")).toBe("HLS");
    expect(getPlatformDisplayName("rumble")).toBe("Rumble");
    expect(getPlatformDisplayName("kick")).toBe("Kick");
    expect(getPlatformDisplayName("linkers")).toBe("Linkers");
    expect(getPlatformDisplayName("peertube")).toBe("Peertube");
  });

  it("matches Bigscreen and channel URLs", () => {
    expect(isBigscreenUrl("https://www.destiny.gg/bigscreen")).toBe(true);
    expect(isBigscreenUrl("https://destiny.gg/bigscreen#twitch/northernlion")).toBe(true);
    expect(isBigscreenUrl("https://www.destiny.gg/embed/chat")).toBe(false);
    expect(isBigscreenUrl("https://youtube.com/watch?v=abc")).toBe(false);

    expect(isDggChannelUrl("https://www.destiny.gg")).toBe(true);
    expect(isDggChannelUrl("https://destiny.gg/bigscreen")).toBe(true);
    expect(isDggChannelUrl("https://www.destiny.gg/bigscreen#kick/destiny")).toBe(false);
  });

  it("parses bare and hash Bigscreen URLs", () => {
    expect(parseBigscreenUrl("https://www.destiny.gg/bigscreen")).toEqual({
      isPrimaryDestiny: true,
      platform: "",
      id: "",
      canonicalUrl: "https://www.destiny.gg/bigscreen",
    });

    expect(parseBigscreenUrl("https://www.destiny.gg/bigscreen#youtube/dQw4w9WgXcQ")).toEqual({
      isPrimaryDestiny: false,
      platform: "youtube",
      rawPlatform: "youtube",
      id: "dQw4w9WgXcQ",
      canonicalUrl: "https://www.destiny.gg/bigscreen#youtube/dQw4w9WgXcQ",
    });

    expect(parseBigscreenUrl("https://destiny.gg/bigscreen#kick/destiny")).toEqual({
      isPrimaryDestiny: false,
      platform: "kick",
      rawPlatform: "kick",
      id: "destiny",
      canonicalUrl: "https://www.destiny.gg/bigscreen#kick/destiny",
    });

    expect(parseBigscreenUrl("https://www.destiny.gg/bigscreen#linkers/arealhumanbean")).toEqual({
      isPrimaryDestiny: false,
      platform: "linkers",
      rawPlatform: "linkers",
      id: "arealhumanbean",
      canonicalUrl: "https://www.destiny.gg/bigscreen#linkers/arealhumanbean",
    });
  });

  it("handles m3u8 URLs containing slashes and percent-encoding", () => {
    const rawHls = "https://cdn.example.com/live/master.m3u8?token=abc";
    const parsed = parseBigscreenUrl(`https://www.destiny.gg/bigscreen#m3u8/${rawHls}`);
    expect(parsed).toEqual({
      isPrimaryDestiny: false,
      platform: "m3u8",
      rawPlatform: "m3u8",
      id: rawHls,
      canonicalUrl: `https://www.destiny.gg/bigscreen#m3u8/${rawHls}`,
    });

    const encoded = parseBigscreenUrl(
      `https://www.destiny.gg/bigscreen#hls/${encodeURIComponent(rawHls)}`
    );
    expect(encoded?.platform).toBe("m3u8");
    expect(encoded?.id).toBe(rawHls);
  });

  it("extracts embed refs from Vyneer-style link strings", () => {
    expect(extractEmbedRefFromLink("twitch/northernlion")).toEqual({
      platform: "twitch",
      id: "northernlion",
    });
    expect(extractEmbedRefFromLink("#rumble/v12345")).toEqual({
      platform: "rumble",
      id: "v12345",
    });
    expect(buildBigscreenUrl("yt", "abc12345678")).toBe(
      "https://www.destiny.gg/bigscreen#youtube/abc12345678"
    );
  });
});
