import { describe, expect, it } from "vitest";
import { createWatchingReporter } from "../src/watching";
import { installMockGrayjayGlobals, type MockSocketRecord } from "./mocks/grayjayRuntime";

describe("watching status reporter", () => {
  it("opens authenticated live.destiny.gg WebSocket and waits for me before sending watching", () => {
    const sockets: MockSocketRecord[] = [];
    installMockGrayjayGlobals(undefined, { sockets });

    const reporter = createWatchingReporter();
    reporter.report("YouTube", "XV96ZSJB0SE");

    expect(sockets).toHaveLength(1);
    const ws = sockets[0];
    expect(ws.url).toBe("wss://live.destiny.gg");
    expect(ws.headers?.Origin).toBe("https://www.destiny.gg");
    expect(ws.useAuth).toBe(true);

    ws.triggerOpen();
    // Must not send before server confirms authentication with {"type":"me"}
    expect(ws.sent).toEqual([]);

    // Ignore unrelated messages
    ws.triggerMessage({ type: "dggApi:streamInfo", data: {} });
    expect(ws.sent).toEqual([]);

    // Once authenticated, immediately sync the current watching target
    ws.triggerMessage({ type: "me", data: { userId: 123 } });
    expect(ws.sent).toEqual([
      JSON.stringify({ type: "watching", data: { platform: "youtube", id: "XV96ZSJB0SE" } }),
    ]);
  });

  it("reuses authenticated socket when switching streams and clears on clear()", () => {
    const sockets: MockSocketRecord[] = [];
    installMockGrayjayGlobals(undefined, { sockets });

    const reporter = createWatchingReporter();
    reporter.report("youtube", "firstId");
    const ws = sockets[0];
    ws.triggerOpen();
    ws.triggerMessage({ type: "me", data: {} });

    reporter.report("kick", "destiny");
    expect(sockets).toHaveLength(1);
    expect(ws.sent).toEqual([
      JSON.stringify({ type: "watching", data: { platform: "youtube", id: "firstId" } }),
      JSON.stringify({ type: "watching", data: { platform: "kick", id: "destiny" } }),
    ]);

    reporter.clear();
    expect(ws.sent[2]).toBe(JSON.stringify({ type: "watching", data: null }));
    expect(ws.closed).toBe(true);
  });

  it("no-ops cleanly when http.socket is unavailable or throws", () => {
    installMockGrayjayGlobals();
    const reporterA = createWatchingReporter();
    expect(() => reporterA.report("youtube", "abc")).not.toThrow();
    expect(() => reporterA.clear()).not.toThrow();

    installMockGrayjayGlobals(undefined, { socketThrows: new Error("socket blocked") });
    const reporterB = createWatchingReporter();
    expect(() => reporterB.report("youtube", "abc")).not.toThrow();
    expect(() => reporterB.clear()).not.toThrow();
  });

  it("works when socket.isOpen is a boolean property (Grayjay Android V8)", () => {
    const sockets: MockSocketRecord[] = [];
    installMockGrayjayGlobals(undefined, { sockets, isOpenAsProperty: true });

    const reporter = createWatchingReporter();
    reporter.report("youtube", "XV96ZSJB0SE");
    const ws = sockets[0];
    ws.triggerOpen();
    ws.triggerMessage({ type: "me", data: { userId: 42 } });

    expect(ws.sent).toEqual([
      JSON.stringify({ type: "watching", data: { platform: "youtube", id: "XV96ZSJB0SE" } }),
    ]);

    reporter.report("kick", "destiny");
    expect(ws.sent).toHaveLength(2);
    expect(ws.sent[1]).toBe(
      JSON.stringify({ type: "watching", data: { platform: "kick", id: "destiny" } })
    );

    reporter.clear();
    expect(ws.sent[2]).toBe(JSON.stringify({ type: "watching", data: null }));
    expect(ws.closed).toBe(true);
  });

  it("connects eagerly and caches dggApi:embeds and dggApi:streamInfo messages", () => {
    const sockets: MockSocketRecord[] = [];
    installMockGrayjayGlobals(undefined, { sockets });

    const reporter = createWatchingReporter();
    expect(reporter.getLiveEmbeds()).toBeNull();
    expect(reporter.getLiveDestinyStreams()).toBeNull();

    reporter.connect();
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
              title: "MORNING RECOVERY",
              createdDate: "2026-12-19T11:06:21+00:00",
              live: true,
              viewers: 17,
            },
          },
        },
      ],
    });

    ws.triggerMessage({
      type: "dggApi:streamInfo",
      data: {
        streams: {
          youtube: { live: true, id: "destinyVid", title: "Live Debate", viewers: 5000 },
        },
      },
    });

    const embeds = reporter.getLiveEmbeds();
    expect(embeds).toHaveLength(2);
    expect(embeds?.[0].platform).toBe("linkers");
    expect(embeds?.[0].id).toBe("arealhumanbean");
    expect(embeds?.[0].dggChatters).toBe(577);
    expect(embeds?.[1].platform).toBe("kick");
    expect(embeds?.[1].id).toBe("naysgarden");

    const streams = reporter.getLiveDestinyStreams();
    expect(streams).toHaveLength(1);
    expect(streams?.[0].platform).toBe("youtube");
    expect(streams?.[0].id).toBe("destinyVid");

    reporter.clear();
    expect(reporter.getLiveEmbeds()).toBeNull();
    expect(reporter.getLiveDestinyStreams()).toBeNull();
  });
});
