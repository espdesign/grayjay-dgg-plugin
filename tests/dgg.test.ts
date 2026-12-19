import { beforeEach, describe, expect, it } from "vitest";
import {
  buildBigscreenFeed,
  formatBigscreenTitle,
  matchesSearchQuery,
  parseDestinyStreamInfo,
  parseVyneerEmbeds,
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

    expect(formatBigscreenTitle(homeFeed[0])).toBe("[YouTube] Destiny — Live Now");
    expect(formatBigscreenTitle(homeFeed[3])).toBe("[Rumble — Unsupported] otherguy (12 DGGers)");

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
});
