import {
  DEFAULT_ICON_URL,
  DEFAULT_PLATFORM_ICONS_BASE_URL,
  DEFAULT_PLUGIN_ICON_URL,
  DESTINY_PLATFORM_PRIORITY,
  DGG_BIGSCREEN_URL,
  DGG_STREAM_INFO_URL,
  PLATFORM_ICON_FILES,
  PLATFORM_NAME,
  PLUGIN_ICON_VERSION,
  VYNEER_EMBEDS_URL,
  safeLog,
  throwScriptError,
} from "./config";
import {
  buildBigscreenUrl,
  extractEmbedRefFromLink,
  getPlatformDisplayName,
  isPlatformSupported,
  normalizePlatform,
} from "./url";

export interface BigscreenItem {
  platform: string;
  id: string;
  supported: boolean;
  isDestiny: boolean;
  title?: string;
  channelName?: string;
  thumbnailUrl?: string;
  viewers?: number;
  dggChatters?: number;
  startedAt?: number;
  duration?: number;
  url: string;
}

export interface BuildFeedOptions {
  includeCommunity: boolean;
  minChatters: number;
  showUnsupported: boolean;
  liveEmbeds?: BigscreenItem[] | null;
  liveDestinyStreams?: BigscreenItem[] | null;
}

interface RawStreamEntry {
  live?: boolean;
  id?: string | number;
  link?: string;
  channel?: string;
  name?: string;
  title?: string;
  status_text?: string;
  statusText?: string;
  game?: string;
  viewers?: number;
  viewer_count?: number;
  preview?: string;
  thumbnail?: string | { url?: string };
  started_at?: string | number;
  startedAt?: string | number;
  duration?: number;
  platform?: string;
  channelId?: string;
}

function toUnixSeconds(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value > 1e12 ? Math.floor(value / 1000) : Math.floor(value);
  }
  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) {
      return Math.floor(parsed / 1000);
    }
  }
  return Math.floor(Date.now() / 1000);
}

function toPositiveNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    return Math.floor(value);
  }
  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed >= 0) {
      return Math.floor(parsed);
    }
  }
  return undefined;
}

function resolveThumbnail(entry: RawStreamEntry, platform: string, id: string): string | undefined {
  if (typeof entry.preview === "string" && entry.preview.trim().length > 0) {
    return entry.preview.trim();
  }
  if (typeof entry.thumbnail === "string" && entry.thumbnail.trim().length > 0) {
    return entry.thumbnail.trim();
  }
  if (entry.thumbnail && typeof entry.thumbnail === "object" && typeof entry.thumbnail.url === "string") {
    return entry.thumbnail.url.trim();
  }
  return getDefaultThumbnailUrl(platform, id);
}

export function getDefaultThumbnailUrl(platform: string, id: string): string {
  const normalized = normalizePlatform(platform);
  if (normalized === "youtube" && /^[A-Za-z0-9_-]{11}$/.test(id)) {
    return `https://i.ytimg.com/vi/${id}/hqdefault_live.jpg`;
  }
  if (normalized === "twitch" && id && !id.includes("/")) {
    return `https://static-cdn.jtvnw.net/previews-ttv/live_user_${id.toLowerCase()}-640x360.jpg`;
  }
  return DEFAULT_ICON_URL;
}

function extractIdFromStreamEntry(platform: string, entry: RawStreamEntry): string | null {
  if (entry.id !== undefined && entry.id !== null && String(entry.id).trim().length > 0) {
    return String(entry.id).trim();
  }
  if (typeof entry.link === "string" && entry.link.trim().length > 0) {
    const fromLink = extractEmbedRefFromLink(entry.link);
    if (fromLink) return fromLink.id;
    return entry.link.trim();
  }
  if (typeof entry.channel === "string" && entry.channel.trim().length > 0) {
    return entry.channel.trim();
  }
  if (typeof entry.channelId === "string" && entry.channelId.trim().length > 0) {
    return entry.channelId.trim();
  }
  if (platform === "kick") {
    return "destiny";
  }
  if (platform === "twitch") {
    return "destiny";
  }
  return null;
}

function parseSingleStreamObject(rawPlatform: string, entry: RawStreamEntry): BigscreenItem | null {
  if (!entry || typeof entry !== "object") return null;
  if (entry.live === false) return null;
  if (entry.live !== true) return null;

  const platform = normalizePlatform(entry.platform || rawPlatform);
  const id = extractIdFromStreamEntry(platform, entry);
  if (!platform || !id) return null;

  const title =
    (typeof entry.title === "string" && entry.title.trim()) ||
    (typeof entry.status_text === "string" && entry.status_text.trim()) ||
    (typeof entry.statusText === "string" && entry.statusText.trim()) ||
    (typeof entry.game === "string" && entry.game.trim()) ||
    undefined;

  return {
    platform,
    id,
    supported: isPlatformSupported(platform),
    isDestiny: true,
    title,
    channelName: "Destiny",
    thumbnailUrl: resolveThumbnail(entry, platform, id),
    viewers: toPositiveNumber(entry.viewers ?? entry.viewer_count),
    startedAt: toUnixSeconds(entry.started_at ?? entry.startedAt),
    duration: typeof entry.duration === "number" && entry.duration > 0 ? Math.floor(entry.duration) : 0,
    url: buildBigscreenUrl(platform, id),
  };
}

function sortDestinyItems(items: BigscreenItem[]): BigscreenItem[] {
  return [...items].sort((a, b) => {
    const pa = DESTINY_PLATFORM_PRIORITY[a.platform] ?? 99;
    const pb = DESTINY_PLATFORM_PRIORITY[b.platform] ?? 99;
    if (pa !== pb) return pa - pb;
    return a.id.localeCompare(b.id);
  });
}

export function parseDestinyStreamInfo(payload: unknown): BigscreenItem[] {
  if (!payload || typeof payload !== "object") return [];
  const root = payload as Record<string, unknown>;
  const data = root.data && typeof root.data === "object" ? (root.data as Record<string, unknown>) : undefined;

  const streamsMap =
    (data?.streams && typeof data.streams === "object" ? (data.streams as Record<string, unknown>) : undefined) ||
    (root.streams && typeof root.streams === "object" ? (root.streams as Record<string, unknown>) : undefined) ||
    (root.platforms && typeof root.platforms === "object" ? (root.platforms as Record<string, unknown>) : undefined);

  const items: BigscreenItem[] = [];
  if (streamsMap) {
    for (const [key, value] of Object.entries(streamsMap)) {
      if (!value || typeof value !== "object") continue;
      const item = parseSingleStreamObject(key, value as RawStreamEntry);
      if (item) {
        items.push(item);
      }
    }
  }

  // Fallback for flat payload: { live: true, platform: "youtube", id: "..." }
  if (items.length === 0 && root.live === true && typeof root.platform === "string") {
    const flatItem = parseSingleStreamObject(root.platform, root as RawStreamEntry);
    if (flatItem) {
      items.push(flatItem);
    }
  }

  return sortDestinyItems(items);
}

interface RawVyneerEmbed {
  link?: string;
  platform?: string;
  channel?: string;
  id?: string | number;
  count?: number | string;
  viewers?: number | string;
  title?: string;
  thumbnail?: string;
  preview?: string;
}

export function parseVyneerEmbeds(payload: unknown): BigscreenItem[] {
  let list: unknown[] = [];
  if (Array.isArray(payload)) {
    list = payload;
  } else if (payload && typeof payload === "object") {
    const obj = payload as Record<string, unknown>;
    if (Array.isArray(obj.embeds)) list = obj.embeds;
    else if (Array.isArray(obj.data)) list = obj.data;
    else if (Array.isArray(obj.items)) list = obj.items;
  }

  const deduped = new Map<string, BigscreenItem>();
  for (const raw of list) {
    if (!raw || typeof raw !== "object") continue;
    const entry = raw as RawVyneerEmbed;

    let platform = typeof entry.platform === "string" ? normalizePlatform(entry.platform) : "";
    let id =
      (typeof entry.channel === "string" && entry.channel.trim()) ||
      (entry.id !== undefined && entry.id !== null ? String(entry.id).trim() : "");

    if ((!platform || !id) && typeof entry.link === "string") {
      const fromLink = extractEmbedRefFromLink(entry.link);
      if (fromLink) {
        if (!platform) platform = fromLink.platform;
        if (!id) id = fromLink.id;
      }
    }

    if (!platform || !id) continue;

    const count = toPositiveNumber(entry.count ?? entry.viewers) ?? 0;
    const key = `${platform}:${id.toLowerCase()}`;
    const existing = deduped.get(key);
    if (existing) {
      existing.dggChatters = (existing.dggChatters ?? 0) + count;
      continue;
    }

    const thumbnailUrl =
      (typeof entry.preview === "string" && entry.preview.trim()) ||
      (typeof entry.thumbnail === "string" && entry.thumbnail.trim()) ||
      getDefaultThumbnailUrl(platform, id);

    deduped.set(key, {
      platform,
      id,
      supported: isPlatformSupported(platform),
      isDestiny: false,
      title: typeof entry.title === "string" && entry.title.trim() ? entry.title.trim() : undefined,
      channelName: id,
      thumbnailUrl,
      dggChatters: count,
      startedAt: Math.floor(Date.now() / 1000),
      duration: 0,
      url: buildBigscreenUrl(platform, id),
    });
  }

  return Array.from(deduped.values()).sort((a, b) => (b.dggChatters ?? 0) - (a.dggChatters ?? 0));
}

interface RawDggLiveEmbed {
  platform?: string;
  id?: string | number;
  count?: number | string;
  mediaItem?: {
    identifier?: {
      platform?: string;
      mediaId?: string;
    };
    metadata?: {
      previewUrl?: string | null;
      displayName?: string | null;
      title?: string | null;
      createdDate?: string | number | null;
      live?: boolean | null;
      viewers?: number | string | null;
    };
  };
}

export function parseDggLiveEmbeds(payload: unknown): BigscreenItem[] {
  let list: unknown[] = [];
  if (Array.isArray(payload)) {
    list = payload;
  } else if (payload && typeof payload === "object") {
    const obj = payload as Record<string, unknown>;
    if (Array.isArray(obj.data)) list = obj.data;
    else if (Array.isArray(obj.embeds)) list = obj.embeds;
  }

  const deduped = new Map<string, BigscreenItem>();
  for (const raw of list) {
    if (!raw || typeof raw !== "object") continue;
    const entry = raw as RawDggLiveEmbed;
    const identifier = entry.mediaItem?.identifier;
    const metadata = entry.mediaItem?.metadata;

    const rawPlatform =
      (typeof identifier?.platform === "string" && identifier.platform) ||
      (typeof entry.platform === "string" && entry.platform) ||
      "";
    const platform = normalizePlatform(rawPlatform);
    const id = (
      (typeof identifier?.mediaId === "string" && identifier.mediaId) ||
      (entry.id !== undefined && entry.id !== null ? String(entry.id) : "")
    ).trim();

    if (!platform || !id) continue;

    const count = toPositiveNumber(entry.count) ?? 0;
    const key = `${platform}:${id.toLowerCase()}`;
    const existing = deduped.get(key);
    if (existing) {
      existing.dggChatters = (existing.dggChatters ?? 0) + count;
      continue;
    }

    const channelName =
      typeof metadata?.displayName === "string" && metadata.displayName.trim()
        ? metadata.displayName.trim()
        : id;
    const title =
      typeof metadata?.title === "string" && metadata.title.trim()
        ? metadata.title.trim()
        : undefined;
    const thumbnailUrl =
      typeof metadata?.previewUrl === "string" && metadata.previewUrl.trim()
        ? metadata.previewUrl.trim()
        : getDefaultThumbnailUrl(platform, id);

    deduped.set(key, {
      platform,
      id,
      supported: isPlatformSupported(platform),
      isDestiny: false,
      title,
      channelName,
      thumbnailUrl,
      viewers: toPositiveNumber(metadata?.viewers),
      dggChatters: count,
      startedAt: toUnixSeconds(metadata?.createdDate),
      duration: 0,
      url: buildBigscreenUrl(platform, id),
    });
  }

  return Array.from(deduped.values()).sort((a, b) => (b.dggChatters ?? 0) - (a.dggChatters ?? 0));
}

export function fetchDestinyStreams(): BigscreenItem[] {
  const response = http.GET(DGG_STREAM_INFO_URL, { Accept: "application/json" }, false);
  if (!response.isOk) {
    throwScriptError(`Failed to fetch Destiny.gg stream info (HTTP ${response.code}).`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(response.body);
  } catch {
    throwScriptError("Destiny.gg stream info returned invalid JSON.");
  }
  return parseDestinyStreamInfo(parsed);
}

export function fetchCommunityEmbeds(): BigscreenItem[] {
  const response = http.GET(VYNEER_EMBEDS_URL, { Accept: "application/json" }, false);
  if (!response.isOk) {
    throwScriptError(`Failed to fetch Vyneer community embeds (HTTP ${response.code}).`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(response.body);
  } catch {
    throwScriptError("Vyneer embeds endpoint returned invalid JSON.");
  }
  return parseVyneerEmbeds(parsed);
}

export function buildBigscreenFeed(options: BuildFeedOptions): BigscreenItem[] {
  let destinyItems: BigscreenItem[] = [];
  let communityItems: BigscreenItem[] = [];
  let destinyError: unknown = null;
  let communityError: unknown = null;

  try {
    destinyItems = fetchDestinyStreams();
  } catch (err) {
    if (options.liveDestinyStreams != null) {
      destinyItems = options.liveDestinyStreams;
    } else {
      destinyError = err;
    }
    safeLog(`Destiny stream fetch failed: ${err instanceof Error ? err.message : String(err)}`);
  }

  if (options.includeCommunity) {
    if (options.liveEmbeds != null) {
      communityItems = options.liveEmbeds;
    } else {
      try {
        communityItems = fetchCommunityEmbeds();
      } catch (err) {
        communityError = err;
        safeLog(`Vyneer embeds fetch failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  if (destinyError && (!options.includeCommunity || communityError)) {
    const msg = destinyError instanceof Error ? destinyError.message : String(destinyError);
    throwScriptError(`Could not load Destiny.gg Bigscreen feeds: ${msg}`);
  }

  const communityByKey = new Map<string, BigscreenItem>();
  for (const item of communityItems) {
    communityByKey.set(`${item.platform}:${item.id.toLowerCase()}`, item);
  }

  const mergedDestiny = destinyItems.map((item) => {
    const match = communityByKey.get(`${item.platform}:${item.id.toLowerCase()}`);
    if (match && typeof match.dggChatters === "number") {
      return { ...item, dggChatters: match.dggChatters };
    }
    return item;
  });

  const destinyKeys = new Set(mergedDestiny.map((i) => `${i.platform}:${i.id.toLowerCase()}`));

  const filteredCommunity = communityItems.filter((item) => {
    const key = `${item.platform}:${item.id.toLowerCase()}`;
    if (destinyKeys.has(key)) return false;
    if ((item.dggChatters ?? 0) < options.minChatters) return false;
    if (!options.showUnsupported && !item.supported) return false;
    return true;
  });

  const filteredDestiny = options.showUnsupported
    ? mergedDestiny
    : mergedDestiny.filter((item) => item.supported);

  return [...filteredDestiny, ...filteredCommunity];
}

export function getPluginIconUrl(sourceUrl?: string): string {
  const versionSuffix = PLUGIN_ICON_VERSION ? `?v=${PLUGIN_ICON_VERSION}` : "";
  if (typeof sourceUrl === "string" && sourceUrl.trim().length > 0) {
    return sourceUrl.trim().replace(/\/[^/?#]+(?:[?#].*)?$/, `/icon.png${versionSuffix}`);
  }
  return DEFAULT_PLUGIN_ICON_URL;
}

export function getPlatformIconUrl(platform: string, sourceUrl?: string): string {
  const normalized = normalizePlatform(platform);
  const file = PLATFORM_ICON_FILES[normalized];
  if (!file) {
    return DEFAULT_ICON_URL;
  }
  const baseUrl =
    typeof sourceUrl === "string" && sourceUrl.trim().length > 0
      ? sourceUrl.trim().replace(/\/[^/?#]+(?:[?#].*)?$/, "/icons")
      : DEFAULT_PLATFORM_ICONS_BASE_URL;
  return `${baseUrl}/${file}`;
}

export function formatAuthorName(item: BigscreenItem): string {
  const label = item.isDestiny ? "Destiny" : item.channelName || item.id;
  const platformLabel = getPlatformDisplayName(item.platform);
  return `${label} · ${platformLabel}`;
}

export function formatBigscreenTitle(item: BigscreenItem): string {
  const platformLabel = getPlatformDisplayName(item.platform);

  if (!item.supported) {
    const label = item.isDestiny ? "Destiny" : item.channelName || item.id;
    const titleSuffix = item.title ? ` — ${item.title}` : "";
    return `[${platformLabel} — Unsupported] ${label}${titleSuffix}`;
  }

  if (item.isDestiny) {
    return item.title || "Destiny";
  }

  return item.title || item.channelName || item.id;
}

export function toPlatformVideo(
  item: BigscreenItem,
  pluginId: string,
  sourceUrl?: string
): PlatformVideo {
  const thumbnailUrl = item.thumbnailUrl || getDefaultThumbnailUrl(item.platform, item.id);
  const authorIdValue = item.isDestiny ? "destiny" : `${item.platform}:${item.id}`;

  return new PlatformVideo({
    id: new PlatformID(PLATFORM_NAME, `${item.platform}:${item.id}`, pluginId),
    name: formatBigscreenTitle(item),
    thumbnails: new Thumbnails([new Thumbnail(thumbnailUrl, 0)]),
    author: new PlatformAuthorLink(
      new PlatformID(PLATFORM_NAME, authorIdValue, pluginId),
      formatAuthorName(item),
      DGG_BIGSCREEN_URL,
      getPluginIconUrl(sourceUrl)
    ),
    uploadDate: item.startedAt ?? Math.floor(Date.now() / 1000),
    duration: item.duration ?? 0,
    viewCount: item.dggChatters ?? item.viewers ?? 0,
    url: item.url,
    isLive: true,
  });
}

export function matchesSearchQuery(item: BigscreenItem, query: string): boolean {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return true;

  const haystack = [
    item.platform,
    getPlatformDisplayName(item.platform),
    item.id,
    `${item.platform}/${item.id}`,
    item.channelName ?? "",
    item.title ?? "",
    item.isDestiny ? "destiny" : "",
    item.supported ? "" : "unsupported",
  ]
    .join(" ")
    .toLowerCase();

  return trimmed.split(/\s+/).every((term) => haystack.includes(term));
}
