import { beforeEach, describe, expect, it } from "vitest";
import { createPluginSource } from "../src/plugin";
import { installMockGrayjayGlobals, type MockSocketRecord } from "./mocks/grayjayRuntime";

describe("Grayjay plugin integration", () => {
  beforeEach(() => {
    installMockGrayjayGlobals((method, url) => {
      if (url.includes("destiny.gg/api/info/stream")) {
        return {
          isOk: true,
          code: 200,
          body: JSON.stringify({
            data: {
              streams: {
                youtube: { live: true, id: "destinyYT11", title: "Main Show", viewers: 9000 },
                kick: { live: true, id: "destiny", title: "Kick Feed", viewers: 3000 },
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
            { link: "twitch/northernlion", count: 40 },
            { link: "rumble/altstream", count: 10 },
            { link: "twitch/smallroom", count: 1 },
          ]),
        };
      }
      if (method === "POST" && url.includes("gql.twitch.tv/gql")) {
        return {
          isOk: true,
          code: 200,
          body: JSON.stringify({
            data: {
              streamPlaybackAccessToken: { value: "tok", signature: "sig" },
              user: {
                displayName: "Northernlion",
                stream: { title: "Isaac", viewersCount: 12000 },
              },
            },
          }),
        };
      }
      if (method === "POST" && url.includes("youtubei/v1/player")) {
        return {
          isOk: true,
          code: 200,
          body: JSON.stringify({
            playabilityStatus: { status: "OK" },
            videoDetails: { videoId: "destinyYT11", title: "Main Show", author: "Destiny", isLive: true },
            streamingData: { hlsManifestUrl: "https://example.com/destiny.m3u8" },
          }),
        };
      }
      return { isOk: false, code: 404, body: "" };
    });
  });

  it("filters Home feed by minChatters while Search returns all active embeds", () => {
    const p = createPluginSource();
    p.enable(
      { id: "dgg-test", name: "Destiny.gg Bigscreen" },
      { minChatters: "5", showCommunityEmbeds: "true", showUnsupportedPlatforms: "true" }
    );

    const home = p.getHome();
    expect(home.results.map((v) => v.url)).toEqual([
      "https://www.destiny.gg/bigscreen#youtube/destinyYT11",
      "https://www.destiny.gg/bigscreen#kick/destiny",
      "https://www.destiny.gg/bigscreen#twitch/northernlion",
      "https://www.destiny.gg/bigscreen#rumble/altstream",
    ]);

    const searchAll = p.search("");
    expect(searchAll.results.map((v) => v.url)).toContain(
      "https://www.destiny.gg/bigscreen#twitch/smallroom"
    );

    const searchFiltered = p.search("small");
    expect(searchFiltered.results).toHaveLength(1);
    expect(searchFiltered.results[0].url).toBe("https://www.destiny.gg/bigscreen#twitch/smallroom");
  });

  it("resolves bare Bigscreen URL to Destiny primary live stream", () => {
    const p = createPluginSource();
    p.enable({ id: "dgg-test", name: "Destiny.gg Bigscreen" }, {});

    const details = p.getContentDetails("https://www.destiny.gg/bigscreen");
    expect(details.isLive).toBe(true);
    expect(details.live?.url).toBe("https://example.com/destiny.m3u8");
    expect(details.video.videoSources.length).toBeGreaterThan(0);
  });

  it("resolves community Twitch embed and attaches DGG live chat window", () => {
    const p = createPluginSource();
    p.enable({ id: "dgg-test", name: "Destiny.gg Bigscreen" }, {});

    const url = "https://www.destiny.gg/bigscreen#twitch/northernlion";
    expect(p.isContentDetailsUrl(url)).toBe(true);

    const details = p.getContentDetails(url);
    expect(details.name).toBe("Isaac");
    expect(details.author.name).toBe("Northernlion · Twitch");
    expect(details.author.thumbnail).toBe(
      "https://espdesign.github.io/grayjay-dgg-plugin/icons/twitch.png"
    );
    expect(details.live?.url).toContain("usher.ttvnw.net/api/channel/hls/northernlion.m3u8");

    const chat = p.getLiveChatWindow(url);
    expect(chat.url).toBe("https://www.destiny.gg/embed/chat");
  });

  it("throws ScriptException for unsupported platform cards", () => {
    const p = createPluginSource();
    p.enable({ id: "dgg-test", name: "Destiny.gg Bigscreen" }, {});

    expect(() =>
      p.getContentDetails("https://www.destiny.gg/bigscreen#rumble/altstream")
    ).toThrow(/Rumble.*not supported yet/i);
  });

  it("supports channel lookup and respects showCommunityEmbeds=false", () => {
    const p = createPluginSource();
    p.enable(
      { id: "dgg-test", name: "Destiny.gg Bigscreen" },
      { showCommunityEmbeds: "false" }
    );

    expect(p.isChannelUrl("https://www.destiny.gg/bigscreen")).toBe(true);
    const channel = p.getChannel("https://www.destiny.gg/bigscreen");
    expect(channel.name).toBe("Destiny.gg Bigscreen");

    const contents = p.getChannelContents("https://www.destiny.gg/bigscreen");
    expect(contents.results).toHaveLength(2);
  });

  it("reports watching status on getContentDetails/getLiveChatWindow and clears on disable()", () => {
    const sockets: MockSocketRecord[] = [];
    installMockGrayjayGlobals((method, url) => {
      if (method === "POST" && url.includes("gql.twitch.tv/gql")) {
        return {
          isOk: true,
          code: 200,
          body: JSON.stringify({
            data: {
              streamPlaybackAccessToken: { value: "tok", signature: "sig" },
              user: { displayName: "Northernlion", stream: { title: "Isaac", viewersCount: 12000 } },
            },
          }),
        };
      }
      return { isOk: false, code: 404, body: "" };
    }, { sockets });

    const p = createPluginSource();
    p.enable({ id: "dgg-test", name: "Destiny.gg Bigscreen" }, {});

    const url = "https://www.destiny.gg/bigscreen#twitch/northernlion";
    p.getContentDetails(url);
    expect(sockets).toHaveLength(1);

    const ws = sockets[0];
    ws.triggerOpen();
    ws.triggerMessage({ type: "me", data: {} });
    expect(ws.sent).toEqual([
      JSON.stringify({ type: "watching", data: { platform: "twitch", id: "northernlion" } }),
    ]);

    p.getLiveChatWindow("https://www.destiny.gg/bigscreen#kick/destiny");
    expect(ws.sent[1]).toBe(
      JSON.stringify({ type: "watching", data: { platform: "kick", id: "destiny" } })
    );

    p.disable();
    expect(ws.sent[2]).toBe(JSON.stringify({ type: "watching", data: null }));
    expect(ws.closed).toBe(true);
  });

  it("shows active dggApi:embeds streams when Destiny is offline and plays Linkers HLS", () => {
    const sockets: MockSocketRecord[] = [];
    installMockGrayjayGlobals(
      (_method, url) => {
        if (url.includes("destiny.gg/api/info/stream")) {
          return {
            isOk: true,
            code: 200,
            body: JSON.stringify({
              data: { streams: { youtube: { live: false }, kick: null, twitch: null } },
            }),
          };
        }
        if (url.includes("linkers.ooo/streaming/api/v1/bootstrap")) {
          return {
            isOk: true,
            code: 200,
            body: JSON.stringify({
              channel: {
                name: "ARealHumanBean",
                slug: "arealhumanbean",
                title: "ARealHumanBean's stream",
                state: "live",
                viewerCount: 966,
                playback: {
                  url: "https://live-r2.linkers.ooo/live/abc/gen/master.m3u8",
                  protocol: "hls",
                },
              },
            }),
          };
        }
        if (url.includes("vyneer.me/tools/embeds")) {
          return { isOk: true, code: 200, body: JSON.stringify([]) };
        }
        return { isOk: false, code: 404, body: "" };
      },
      { sockets }
    );

    const p = createPluginSource();
    p.enable(
      { id: "dgg-test", name: "Destiny.gg Bigscreen" },
      { minChatters: "5", showCommunityEmbeds: "true", showUnsupportedPlatforms: "true" }
    );

    expect(sockets).toHaveLength(1);
    const ws = sockets[0];
    ws.triggerOpen();
    ws.triggerMessage({
      type: "dggApi:embeds",
      data: [
        {
          platform: "linkers",
          id: "arealhumanbean",
          count: 577,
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
      ],
    });

    const home = p.getHome();
    expect(home.results.map((v) => v.url)).toEqual([
      "https://www.destiny.gg/bigscreen#linkers/arealhumanbean",
      "https://www.destiny.gg/bigscreen#kick/naysgarden",
    ]);
    expect(home.results[0].name).toBe("ARealHumanBean's stream");
    expect(home.results[0].author.name).toBe("ARealHumanBean · Linkers");
    expect(home.results[0].author.thumbnail).toBe(
      "https://espdesign.github.io/grayjay-dgg-plugin/icons/linkers.png"
    );
    expect(home.results[0].viewCount).toBe(577);
    expect(home.results[1].name).toBe("MORNING RECOVERY AND RESCUE SHOW SHOW!");
    expect(home.results[1].author.name).toBe("NaysGarden · Kick");
    expect(home.results[1].author.thumbnail).toBe(
      "https://espdesign.github.io/grayjay-dgg-plugin/icons/kick.png"
    );
    expect(home.results[1].viewCount).toBe(14);

    const details = p.getContentDetails("https://www.destiny.gg/bigscreen#linkers/arealhumanbean");
    expect(details.name).toBe("ARealHumanBean's stream");
    expect(details.author.name).toBe("ARealHumanBean · Linkers");
    expect(details.author.thumbnail).toBe(
      "https://espdesign.github.io/grayjay-dgg-plugin/icons/linkers.png"
    );
    expect(details.viewCount).toBe(577);
    expect(details.isLive).toBe(true);
    expect(details.live?.url).toBe("https://live-r2.linkers.ooo/live/abc/gen/master.m3u8");
    expect(details.live?.requestModifier?.headers).toEqual({
      Referer: "https://linkers.ooo/",
      Origin: "https://linkers.ooo",
    });
  });
});
