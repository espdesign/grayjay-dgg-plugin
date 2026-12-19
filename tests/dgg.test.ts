import { beforeEach, describe, expect, it } from "vitest";
import {
  buildBigscreenFeed,
  formatAuthorName,
  formatBigscreenTitle,
  getPlatformIconUrl,
  matchesSearchQuery,
  parseDestinyStreamInfo,
  parseDggLiveEmbeds,
  parseVyneerEmbeds,
  toPlatformVideo,
} from "../src/dgg";
import { installMockGrayjayGlobals } from "./mocks/grayjayRuntime";

describe("dgg stream info and vyneer embeds", () => {
  beforeEach(() => {
    installMockGrayjayGlobals();
  });

  it("parses multistream Destiny v2 payload as separate cards in priority order", () => {
    const payload = {
      data: {
        streams: {
          kick: {
            live: true,
            id: "destiny",
            title: "Kick Multistream",
            viewers: 4200,
          },
          youtube: {
            live: true,
            id: "abc12345678",
            status_text: "Main Stream Debate",
            viewers: 9500,
          },
          twitch: {
            live: false,
            id: "destiny",
          },
        },
      },
    };

    const items = parseDestinyStreamInfo(payload);
    expect(items).toHaveLength(2);
    expect(items[0].platform).toBe("youtube");
    expect(items[0].id).toBe("abc12345678");
    expect(items[0].isDestiny).toBe(true);
    expect(items[0].title).toBe("Main Stream Debate");

    expect(items[1].platform).toBe("kick");
    expect(items[1].id).toBe("destiny");
    expect(items[1].title).toBe("Kick Multistream");
  });

  it("parses fallback flat Destiny payload", () => {
    const items = parseDestinyStreamInfo({
      live: true,
      platform: "youtube",
      id: "xyz98765432",
      title: "Flat Payload",
      viewers: 1000,
    });
    expect(items).toHaveLength(1);
    expect(items[0].platform).toBe("youtube");
    expect(items[0].id).toBe("xyz98765432");
  });

  it("parses and sorts Vyneer embeds descending by DGG chatters and deduplicates", () => {
    const embeds = parseVyneerEmbeds([
      { link: "twitch/smallstream", count: 3 },
      { platform: "twitch", channel: "Northernlion", count: 42 },
      { platform: "twitch", channel: "northernlion", count: 8 },
      { link: "rumble/somehost", count: 25 },
    ]);

    expect(embeds).toHaveLength(3);
    expect(embeds[0].platform).toBe("twitch");
    expect(embeds[0].dggChatters).toBe(50);
    expect(embeds[1].platform).toBe("rumble");
    expect(embeds[1].supported).toBe(false);
    expect(embeds[1].dggChatters).toBe(25);
    expect(embeds[2].id).toBe("smallstream");
  });

  it("deduplicates Destiny live streams, applies threshold, and keeps unsupported platforms labeled", () => {
    installMockGrayjayGlobals((_method, url) => {
      if (url.includes("destiny.gg/api/info/stream")) {
        return {
          isOk: true,
          code: 200,
          body: JSON.stringify({
            data: {
              streams: {
                youtube: { live: true, id: "destinyVid1", title: "Live Now", viewers: 8000 },
                kick: { live: true, id: "destiny", title: "Kick Live", viewers: 2000 },
              },
            },
          }),
        };
      }
      if (url.includes("vyneer.me/tools/embeds?t=30")) {
        return {
          isOk: true,
          code: 200,
          body: JSON.stringify([
            { link: "youtube/destinyVid1", count: 1500 },
            { link: "twitch/nl", count: 30 },
            { link: "rumble/otherguy", count: 12 },
            { link: "twitch/tiny", count: 2 },
          ]),
        };
      }
      return { isOk: false, code: 404, body: "" };
    });

    const homeFeed = buildBigscreenFeed({
      includeCommunity: true,
      minChatters: 5,
      showUnsupported: true,
    });

    expect(homeFeed.map((i) => `${i.platform}:${i.id}`)).toEqual([
      "youtube:destinyVid1",
      "kick:destiny",
      "twitch:nl",
      "rumble:otherguy",
    ]);

    expect(formatBigscreenTitle(homeFeed[0])).toBe("Live Now");
    expect(formatAuthorName(homeFeed[0])).toBe("Destiny · YouTube");
    expect(homeFeed[0].dggChatters).toBe(1500);
    const ytCard = toPlatformVideo(homeFeed[0], "test-plugin");
    expect(ytCard.viewCount).toBe(1500);
    expect(ytCard.author.name).toBe("Destiny · YouTube");
    expect(ytCard.author.thumbnail).toBe(
      "https://espdesign.github.io/grayjay-dgg-plugin/icons/youtube.png"
    );

    expect(homeFeed[1].dggChatters).toBeUndefined();
    const kickCard = toPlatformVideo(
      homeFeed[1],
      "test-plugin",
      "https://espdesign.github.io/grayjay-dgg-plugin/staging/config.json"
    );
    expect(kickCard.viewCount).toBe(2000);
    expect(kickCard.author.name).toBe("Destiny · Kick");
    expect(kickCard.author.thumbnail).toBe(
      "https://espdesign.github.io/grayjay-dgg-plugin/staging/icons/kick.png"
    );

    expect(formatBigscreenTitle(homeFeed[3])).toBe("[Rumble — Unsupported] otherguy");
    expect(toPlatformVideo(homeFeed[3], "test-plugin").viewCount).toBe(12);
    expect(getPlatformIconUrl("linkers")).toBe(
      "https://espdesign.github.io/grayjay-dgg-plugin/icons/linkers.png"
    );
    expect(getPlatformIconUrl("unknownplatform")).toBe("https://www.destiny.gg/favicon-192x192.png");

    const searchFeed = buildBigscreenFeed({
      includeCommunity: true,
      minChatters: 0,
      showUnsupported: true,
    });
    expect(searchFeed.map((i) => `${i.platform}:${i.id}`)).toContain("twitch:tiny");
    expect(matchesSearchQuery(searchFeed[searchFeed.length - 1], "tiny")).toBe(true);
    expect(matchesSearchQuery(homeFeed[3], "rumble unsupported")).toBe(true);
  });

  it("tolerates one upstream endpoint failing", () => {
    installMockGrayjayGlobals((_method, url) => {
      if (url.includes("destiny.gg/api/info/stream")) {
        return { isOk: false, code: 503, body: "" };
      }
      return {
        isOk: true,
        code: 200,
        body: JSON.stringify([{ link: "twitch/fallback", count: 20 }]),
      };
    });

    const feed = buildBigscreenFeed({
      includeCommunity: true,
      minChatters: 5,
      showUnsupported: true,
    });
    expect(feed).toHaveLength(1);
    expect(feed[0].id).toBe("fallback");
  });

  it("parses dggApi:embeds payload with rich metadata, deduplicates, and sorts by DGG chatters", () => {
    const items = parseDggLiveEmbeds([
      {
        platform: "kick",
        id: "naysgarden",
        count: 14,
        mediaItem: {
          identifier: { platform: "kick", mediaId: "naysgarden" },
          metadata: {
            previewUrl: "https://web.kick.com/api/v1/channels/3159519/thumbnail.jpeg?height=720",
            displayName: "NaysGarden",
            title: "MORNING RECOVERY AND RESCUE SHOW SHOW!",
            createdDate: "2026-12-19T11:06:21+00:00",
            live: true,
            viewers: 17,
          },
        },
      },
      {
        platform: "linkers",
        id: "arealhumanbean",
        count: 500,
        mediaItem: {
          identifier: { platform: "linkers", mediaId: "arealhumanbean" },
          metadata: {
            previewUrl: null,
            displayName: "ARealHumanBean",
            title: "ARealHumanBean's stream",
            createdDate: null,
            live: true,
            viewers: 986,
          },
        },
      },
      {
        platform: "linkers",
        id: "ARealHumanBean",
        count: 77,
      },
    ]);

    expect(items).toHaveLength(2);
    expect(items[0].platform).toBe("linkers");
    expect(items[0].id).toBe("arealhumanbean");
    expect(items[0].channelName).toBe("ARealHumanBean");
    expect(items[0].title).toBe("ARealHumanBean's stream");
    expect(items[0].viewers).toBe(986);
    expect(items[0].dggChatters).toBe(577);
    expect(items[0].supported).toBe(true);
    expect(items[0].url).toBe("https://www.destiny.gg/bigscreen#linkers/arealhumanbean");

    expect(items[1].platform).toBe("kick");
    expect(items[1].id).toBe("naysgarden");
    expect(items[1].channelName).toBe("NaysGarden");
    expect(items[1].title).toBe("MORNING RECOVERY AND RESCUE SHOW SHOW!");
    expect(items[1].thumbnailUrl).toBe(
      "https://web.kick.com/api/v1/channels/3159519/thumbnail.jpeg?height=720"
    );
    expect(items[1].viewers).toBe(17);
    expect(items[1].dggChatters).toBe(14);
    expect(items[1].supported).toBe(true);
  });

  it("prefers liveEmbeds over Vyneer and falls back to Vyneer when liveEmbeds is null", () => {
    const calledUrls: string[] = [];
    installMockGrayjayGlobals((_method, url) => {
      calledUrls.push(url);
      if (url.includes("destiny.gg/api/info/stream")) {
        return { isOk: true, code: 200, body: JSON.stringify({ data: { streams: {} } }) };
      }
      if (url.includes("vyneer.me/tools/embeds")) {
        return {
          isOk: true,
          code: 200,
          body: JSON.stringify([{ link: "youtube/fallback123", count: 10 }]),
        };
      }
      return { isOk: false, code: 404, body: "" };
    });

    const liveEmbeds = parseDggLiveEmbeds([
      {
        platform: "linkers",
        id: "arealhumanbean",
        count: 577,
        mediaItem: {
          identifier: { platform: "linkers", mediaId: "arealhumanbean" },
          metadata: { displayName: "ARealHumanBean", title: "Live Stream", viewers: 986 },
        },
      },
    ]);

    const fromLive = buildBigscreenFeed({
      includeCommunity: true,
      minChatters: 5,
      showUnsupported: true,
      liveEmbeds,
    });
    expect(fromLive.map((i) => `${i.platform}:${i.id}`)).toEqual(["linkers:arealhumanbean"]);
    expect(calledUrls.some((u) => u.includes("vyneer.me"))).toBe(false);

    const fromEmptyLive = buildBigscreenFeed({
      includeCommunity: true,
      minChatters: 5,
      showUnsupported: true,
      liveEmbeds: [],
    });
    expect(fromEmptyLive).toEqual([]);
    expect(calledUrls.some((u) => u.includes("vyneer.me"))).toBe(false);

    const fromFallback = buildBigscreenFeed({
      includeCommunity: true,
      minChatters: 5,
      showUnsupported: true,
      liveEmbeds: null,
    });
    expect(fromFallback.map((i) => `${i.platform}:${i.id}`)).toEqual(["youtube:fallback123"]);
    expect(calledUrls.some((u) => u.includes("vyneer.me"))).toBe(true);
  });
});
