import { beforeEach, describe, expect, it } from "vitest";
import { extractEmbedStream } from "../src/extractors";
import { installMockGrayjayGlobals } from "./mocks/grayjayRuntime";

describe("stream extractors", () => {
  beforeEach(() => {
    installMockGrayjayGlobals();
  });

  it("extracts YouTube live HLS stream via InnerTube ANDROID client without Origin header", () => {
    installMockGrayjayGlobals((method, url, _body, headers) => {
      expect(method).toBe("POST");
      expect(url).toContain("youtubei/v1/player");
      expect(headers?.["X-YouTube-Client-Name"]).toBe("3");
      expect(headers?.["X-YouTube-Client-Version"]).toBe("20.10.38");
      expect(headers?.Origin).toBeUndefined();
      return {
        isOk: true,
        code: 200,
        body: JSON.stringify({
          playabilityStatus: { status: "OK" },
          videoDetails: {
            videoId: "abc12345678",
            title: "Destiny Live",
            author: "Destiny",
            isLive: true,
            viewCount: "12345",
            lengthSeconds: "0",
            shortDescription: "Live political stream",
            thumbnail: { thumbnails: [{ url: "https://i.ytimg.com/vi/abc12345678/maxres.jpg", width: 1280 }] },
          },
          streamingData: {
            hlsManifestUrl: "https://manifest.googlevideo.com/api/manifest/hls_variant/live.m3u8",
          },
        }),
      };
    });

    const result = extractEmbedStream("youtube", "abc12345678");
    expect(result.isLive).toBe(true);
    expect(result.title).toBe("Destiny Live");
    expect(result.viewCount).toBe(12345);
    expect(result.hlsUrl).toContain(".m3u8");
  });

  it("falls back to YouTube dashManifestUrl when hlsManifestUrl is absent", () => {
    installMockGrayjayGlobals((_method, _url, _body, headers) => {
      expect(headers?.["X-YouTube-Client-Name"]).toBe("3");
      expect(headers?.Origin).toBeUndefined();
      return {
        isOk: true,
        code: 200,
        body: JSON.stringify({
          playabilityStatus: { status: "OK" },
          videoDetails: {
            videoId: "dashVid1234",
            title: "DASH Stream",
            author: "Destiny",
            isLive: true,
            lengthSeconds: "0",
          },
          streamingData: {
            dashManifestUrl: "https://manifest.googlevideo.com/api/manifest/dash/live.mpd",
          },
        }),
      };
    });

    const result = extractEmbedStream("youtube", "dashVid1234");
    expect(result.hlsUrl).toBeUndefined();
    expect(result.dashUrl).toBe("https://manifest.googlevideo.com/api/manifest/dash/live.mpd");
    expect(result.isLive).toBe(true);
  });

  it("resolves YouTube channel handle via /live page before InnerTube call", () => {
    const calls: string[] = [];
    installMockGrayjayGlobals((_method, url) => {
      calls.push(url);
      if (url.includes("/@destiny/live")) {
        return {
          isOk: true,
          code: 200,
          body: `<link rel="canonical" href="https://www.youtube.com/watch?v=liveVid1234">`,
        };
      }
      return {
        isOk: true,
        code: 200,
        body: JSON.stringify({
          playabilityStatus: { status: "OK" },
          videoDetails: { videoId: "liveVid1234", title: "Resolved Live", isLive: true },
          streamingData: { hlsManifestUrl: "https://example.com/yt.m3u8" },
        }),
      };
    });

    const result = extractEmbedStream("youtube", "@destiny");
    expect(calls[0]).toBe("https://www.youtube.com/@destiny/live");
    expect(result.hlsUrl).toBe("https://example.com/yt.m3u8");
  });

  it("extracts Kick HLS playback URL and reports offline channels cleanly", () => {
    installMockGrayjayGlobals((_method, url) => {
      if (url.includes("/channels/destiny")) {
        return {
          isOk: true,
          code: 200,
          body: JSON.stringify({
            playback_url: "https://fa723fc1b171.us-west-2.playback.live-video.net/api/video/v1/destiny.m3u8",
            user: { username: "Destiny", profile_pic: "https://kick.com/avatar.png" },
            livestream: {
              is_live: true,
              session_title: "Kick Session",
              viewer_count: 3500,
              thumbnail: { url: "https://kick.com/thumb.jpg" },
              categories: [{ name: "Just Chatting" }],
            },
          }),
        };
      }
      return {
        isOk: true,
        code: 200,
        body: JSON.stringify({ playback_url: null, livestream: null }),
      };
    });

    const live = extractEmbedStream("kick", "destiny");
    expect(live.hlsUrl).toContain(".m3u8");
    expect(live.authorName).toBe("Destiny");
    expect(live.viewCount).toBe(3500);
    expect(live.headers?.Referer).toBe("https://kick.com/");

    expect(() => extractEmbedStream("kick", "offlineuser")).toThrow(/currently offline/i);
  });

  it("extracts Twitch Usher HLS URL from GQL playback token", () => {
    installMockGrayjayGlobals((_method, url) => {
      expect(url).toBe("https://gql.twitch.tv/gql");
      return {
        isOk: true,
        code: 200,
        body: JSON.stringify({
          data: {
            streamPlaybackAccessToken: {
              value: "{\"channel\":\"northernlion\"}",
              signature: "sig123abc",
            },
            user: {
              displayName: "Northernlion",
              profileImageURL: "https://static-cdn.jtvnw.net/nl.png",
              stream: {
                title: "The Bazaar",
                viewersCount: 15000,
                game: { name: "The Bazaar" },
                previewImageURL: "https://static-cdn.jtvnw.net/nl-preview.jpg",
              },
            },
          },
        }),
      };
    });

    const result = extractEmbedStream("twitch", "Northernlion");
    expect(result.authorName).toBe("Northernlion");
    expect(result.viewCount).toBe(15000);
    expect(result.hlsUrl).toContain("https://usher.ttvnw.net/api/channel/hls/northernlion.m3u8");
    expect(result.hlsUrl).toContain("sig=sig123abc");
  });

  it("passes through direct HLS URLs and decodes percent-encoding", () => {
    const target = "https://stream.example.com/live/index.m3u8";
    const result = extractEmbedStream("m3u8", encodeURIComponent(target));
    expect(result.hlsUrl).toBe(target);
    expect(result.isLive).toBe(true);

    expect(() => extractEmbedStream("m3u8", "not-a-url")).toThrow(/Invalid HLS stream URL/i);
  });

  it("extracts Linkers HLS stream and handles reconnecting, offline, and 404 states", () => {
    installMockGrayjayGlobals((_method, url) => {
      if (url.includes("channel=arealhumanbean")) {
        return {
          isOk: true,
          code: 200,
          body: JSON.stringify({
            channel: {
              id: "17f31294-717d-4d1d-87fe-15afa21e29d8",
              name: "ARealHumanBean",
              slug: "arealhumanbean",
              title: "ARealHumanBean's stream",
              description: "Movie night",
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
      if (url.includes("channel=reconnectinguser")) {
        return {
          isOk: true,
          code: 200,
          body: JSON.stringify({
            channel: {
              name: "ReconnectingUser",
              slug: "reconnectinguser",
              state: "reconnecting",
              playback: null,
            },
          }),
        };
      }
      if (url.includes("channel=startinguser")) {
        return {
          isOk: true,
          code: 200,
          body: JSON.stringify({
            channel: {
              name: "StartingUser",
              slug: "startinguser",
              state: "starting",
              playback: null,
            },
          }),
        };
      }
      if (url.includes("channel=offlineuser")) {
        return {
          isOk: true,
          code: 200,
          body: JSON.stringify({
            channel: {
              name: "OfflineUser",
              slug: "offlineuser",
              state: "offline",
              playback: null,
            },
          }),
        };
      }
      return { isOk: false, code: 404, body: JSON.stringify({ error: { code: "not_found" } }) };
    });

    const live = extractEmbedStream("linkers", "arealhumanbean");
    expect(live.hlsUrl).toBe("https://live-r2.linkers.ooo/live/abc/gen/master.m3u8");
    expect(live.authorName).toBe("ARealHumanBean");
    expect(live.title).toBe("ARealHumanBean's stream");
    expect(live.viewCount).toBe(966);
    expect(live.isLive).toBe(true);
    expect(live.headers).toEqual({
      Referer: "https://linkers.ooo/",
      Origin: "https://linkers.ooo",
    });

    expect(() => extractEmbedStream("linkers", "reconnectinguser")).toThrow(/currently reconnecting/i);
    expect(() => extractEmbedStream("linkers", "startinguser")).toThrow(/currently starting/i);
    expect(() => extractEmbedStream("linkers", "offlineuser")).toThrow(/currently offline/i);
    expect(() => extractEmbedStream("linkers", "missinguser")).toThrow(/was not found/i);
  });

  it("throws actionable error for unsupported platforms", () => {
    expect(() => extractEmbedStream("rumble", "v99999")).toThrow(
      /Rumble.*not supported yet.*destiny\.gg\/bigscreen#rumble\/v99999/i
    );
  });
});
