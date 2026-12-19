import {
  DEFAULT_BANNER_URL,
  DEFAULT_ICON_URL,
  DEFAULT_PLUGIN_ID,
  DEFAULT_SETTINGS,
  DGG_BASE_URL,
  DGG_BIGSCREEN_URL,
  DGG_EMBED_CHAT_URL,
  PLATFORM_NAME,
  PLUGIN_VERSION,
  type PluginSettings,
  parseSettings,
  safeLog,
  throwScriptError,
} from "./config";
import {
  buildBigscreenFeed,
  fetchDestinyStreams,
  getDefaultThumbnailUrl,
  getPlatformIconUrl,
  matchesSearchQuery,
  toPlatformVideo,
} from "./dgg";
import { extractEmbedStream } from "./extractors";
import type { IVideoSource, LiveChatWindowDescriptor, PluginConfig } from "./types/grayjay";
import {
  buildBigscreenUrl,
  getPlatformDisplayName,
  isBigscreenUrl,
  isDggChannelUrl,
  isPlatformSupported,
  parseBigscreenUrl,
} from "./url";
import { createWatchingReporter } from "./watching";

export interface PluginRuntimeState {
  config: PluginConfig | null;
  settings: PluginSettings;
}

export function createPluginSource(): PluginSource {
  const state: PluginRuntimeState = {
    config: null,
    settings: { ...DEFAULT_SETTINGS },
  };
  const watching = createWatchingReporter();

  function getPluginId(): string {
    return state.config?.id || (typeof plugin !== "undefined" ? plugin?.config?.id : undefined) || DEFAULT_PLUGIN_ID;
  }

  function getSourceUrl(): string | undefined {
    return state.config?.sourceUrl || (typeof plugin !== "undefined" ? plugin?.config?.sourceUrl : undefined);
  }

  function getEffectiveSettings(): PluginSettings {
    if (typeof plugin !== "undefined" && plugin?.settings && Object.keys(plugin.settings).length > 0) {
      return parseSettings(plugin.settings);
    }
    return state.settings;
  }

  return {
    enable(conf?: PluginConfig, settings?: Record<string, unknown>, _savedState?: string): void {
      state.config = conf ?? null;
      state.settings = parseSettings(settings);
      watching.connect();
      safeLog(
        `Enabled ${PLATFORM_NAME} plugin v${PLUGIN_VERSION} (config v${conf?.version ?? "?"}, minChatters=${state.settings.minChatters}).`
      );
    },

    saveState(): string {
      return JSON.stringify({ version: 1 });
    },

    disable(): void {
      watching.clear();
      safeLog(`Disabled ${PLATFORM_NAME} plugin.`);
    },

    getHome(): VideoPager {
      watching.connect();
      const settings = getEffectiveSettings();
      const items = buildBigscreenFeed({
        includeCommunity: settings.showCommunityEmbeds,
        minChatters: settings.minChatters,
        showUnsupported: settings.showUnsupportedPlatforms,
        liveEmbeds: watching.getLiveEmbeds(),
        liveDestinyStreams: watching.getLiveDestinyStreams(),
      });

      const pluginId = getPluginId();
      const sourceUrl = getSourceUrl();
      const videos = items.map((item) => toPlatformVideo(item, pluginId, sourceUrl));
      return new VideoPager(videos, false);
    },

    searchSuggestions(_query: string): string[] {
      return [];
    },

    getSearchCapabilities() {
      return {
        types: [typeof Type !== "undefined" ? Type.Feed.Mixed : "MIXED"],
        sorts: [typeof Type !== "undefined" ? Type.Order.Chronological : "CHRONOLOGICAL"],
        filters: [],
      };
    },

    search(query: string): VideoPager {
      watching.connect();
      const settings = getEffectiveSettings();
      // Search always includes ALL active embeds regardless of the Home chatter threshold.
      const items = buildBigscreenFeed({
        includeCommunity: true,
        minChatters: 0,
        showUnsupported: settings.showUnsupportedPlatforms,
        liveEmbeds: watching.getLiveEmbeds(),
        liveDestinyStreams: watching.getLiveDestinyStreams(),
      });

      const pluginId = getPluginId();
      const sourceUrl = getSourceUrl();
      const matches = items
        .filter((item) => matchesSearchQuery(item, query || ""))
        .map((item) => toPlatformVideo(item, pluginId, sourceUrl));

      return new VideoPager(matches, false);
    },

    isChannelUrl(url: string): boolean {
      return isDggChannelUrl(url);
    },

    getChannel(_url: string): PlatformChannel {
      return new PlatformChannel({
        id: new PlatformID(PLATFORM_NAME, "destinygg-bigscreen", getPluginId()),
        name: "Destiny.gg Bigscreen",
        thumbnail: DEFAULT_ICON_URL,
        banner: DEFAULT_BANNER_URL,
        subscribers: 0,
        description:
          "Live streams and active community embeds from destiny.gg/bigscreen with integrated DGG chat.",
        url: DGG_BIGSCREEN_URL,
        links: {
          Bigscreen: DGG_BIGSCREEN_URL,
          Website: DGG_BASE_URL,
        },
      });
    },

    getChannelContents(_url: string): VideoPager {
      return this.getHome();
    },

    isContentDetailsUrl(url: string): boolean {
      return isBigscreenUrl(url);
    },

    getContentDetails(url: string): PlatformVideoDetails {
      const parsed = parseBigscreenUrl(url);
      if (!parsed) {
        throwScriptError(`Invalid Destiny.gg Bigscreen URL: "${url}".`);
      }

      let targetPlatform = parsed.platform;
      let targetId = parsed.id;
      let matchingItem;

      if (parsed.isPrimaryDestiny) {
        const destinyStreams = fetchDestinyStreams();
        const primary =
          destinyStreams.find((s) => s.supported) ?? destinyStreams[0];
        if (!primary) {
          throwScriptError("Destiny is currently offline.");
        }
        targetPlatform = primary.platform;
        targetId = primary.id;
        matchingItem = primary;
      }

      const canonicalUrl = buildBigscreenUrl(targetPlatform, targetId);
      if (!isPlatformSupported(targetPlatform)) {
        const label = getPlatformDisplayName(targetPlatform);
        throwScriptError(
          `Platform "${label}" is not supported yet. Open it on the web: ${canonicalUrl}`
        );
      }

      const liveEmbeds = watching.getLiveEmbeds();
      if (liveEmbeds) {
        const targetIdLower = targetId.toLowerCase();
        const liveMatch = liveEmbeds.find(
          (i) => i.platform === targetPlatform && i.id.toLowerCase() === targetIdLower
        );
        if (!matchingItem) {
          matchingItem = liveMatch;
        } else if (liveMatch && typeof liveMatch.dggChatters === "number") {
          matchingItem = { ...matchingItem, dggChatters: liveMatch.dggChatters };
        }
      }

      const extracted = extractEmbedStream(targetPlatform, targetId, matchingItem);
      const sources: IVideoSource[] = [];
      let liveSource: HLSSource | undefined;

      if (extracted.hlsUrl) {
        const hls = new HLSSource({
          name: "HLS",
          url: extracted.hlsUrl,
          duration: extracted.duration,
          priority: true,
          requestModifier: extracted.headers ? { headers: extracted.headers } : undefined,
        });
        sources.push(hls);
        if (extracted.isLive) {
          liveSource = hls;
        }
      }

      if (extracted.dashUrl && typeof DashSource === "function") {
        sources.push(
          new DashSource({
            name: "DASH",
            url: extracted.dashUrl,
            duration: extracted.duration,
            priority: !extracted.hlsUrl,
            requestModifier: extracted.headers ? { headers: extracted.headers } : undefined,
          })
        );
      }

      if (extracted.videoSources && extracted.videoSources.length > 0) {
        for (const fmt of extracted.videoSources) {
          sources.push(
            new VideoUrlSource({
              name: fmt.name,
              url: fmt.url,
              width: fmt.width,
              height: fmt.height,
              container: fmt.container,
              codec: fmt.codec,
              bitrate: fmt.bitrate,
              duration: fmt.duration ?? extracted.duration,
              requestModifier: extracted.headers ? { headers: extracted.headers } : undefined,
            })
          );
        }
      }

      if (sources.length === 0) {
        throwScriptError(`No playable video streams found for ${canonicalUrl}.`);
      }

      const pluginId = getPluginId();
      const platformLabel = getPlatformDisplayName(targetPlatform);
      const thumbnailUrl = extracted.thumbnailUrl || getDefaultThumbnailUrl(targetPlatform, targetId);
      const description = extracted.description
        ? `${extracted.description}\n\nBigscreen: ${canonicalUrl}`
        : `Watching on Destiny.gg Bigscreen: ${canonicalUrl}`;

      watching.report(targetPlatform, targetId);

      return new PlatformVideoDetails({
        id: new PlatformID(PLATFORM_NAME, `${targetPlatform}:${targetId}`, pluginId),
        name: extracted.title,
        thumbnails: new Thumbnails([new Thumbnail(thumbnailUrl, 0)]),
        author: new PlatformAuthorLink(
          new PlatformID(PLATFORM_NAME, `${targetPlatform}:${targetId}:author`, pluginId),
          `${extracted.authorName} · ${platformLabel}`,
          DGG_BIGSCREEN_URL,
          getPlatformIconUrl(targetPlatform, getSourceUrl())
        ),
        uploadDate: matchingItem?.startedAt ?? Math.floor(Date.now() / 1000),
        duration: extracted.duration,
        viewCount: matchingItem?.dggChatters ?? extracted.viewCount,
        url: canonicalUrl,
        isLive: extracted.isLive,
        description,
        video: new VideoSourceDescriptor(sources),
        live: liveSource,
        subtitles: [],
      });
    },

    getComments(_url: string): CommentPager {
      return new CommentPager([], false);
    },

    getLiveChatWindow(url: string): LiveChatWindowDescriptor {
      const parsed = parseBigscreenUrl(url);
      if (parsed && !parsed.isPrimaryDestiny && parsed.platform && parsed.id) {
        watching.report(parsed.platform, parsed.id);
      }
      return {
        url: DGG_EMBED_CHAT_URL,
        removeElements: [],
      };
    },
  };
}
