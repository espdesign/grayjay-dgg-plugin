export interface HttpResponse {
  isOk: boolean;
  code: number;
  body: string;
  headers: Record<string, string | string[]>;
  url?: string;
}

export interface SocketHandlers {
  open?: () => void;
  message?: (msg: string) => void;
  closing?: () => void;
  closed?: () => void;
  failure?: (err: string) => void;
}

export interface HttpSocket {
  isOpen: boolean | (() => boolean);
  connect(handlers: SocketHandlers): void;
  send(msg: string): void;
  close(code?: number, reason?: string): void;
}

export interface HttpClient {
  GET(url: string, headers?: Record<string, string>, useAuth?: boolean): HttpResponse;
  POST(
    url: string,
    body: string,
    headers?: Record<string, string>,
    useAuth?: boolean
  ): HttpResponse;
  socket?(url: string, headers?: Record<string, string>, useAuth?: boolean): HttpSocket;
}

export interface PluginConfig {
  id: string;
  name: string;
  description?: string;
  author?: string;
  authorUrl?: string;
  platformUrl?: string;
  sourceUrl?: string;
  repositoryUrl?: string;
  scriptUrl?: string;
  version?: number;
  iconUrl?: string;
  packages?: string[];
  allowUrls?: string[];
  constants?: Record<string, string>;
  settings?: Array<{
    variable: string;
    name: string;
    description?: string;
    type: string;
    default: string;
    options?: string[];
  }>;
}

export interface LiveChatWindowDescriptor {
  url: string;
  removeElements?: string[];
}

export interface ThumbnailDef {
  url: string;
  quality: number;
}

export interface PlatformVideoDef {
  id: PlatformID;
  name: string;
  thumbnails: Thumbnails;
  author: PlatformAuthorLink;
  uploadDate: number;
  duration: number;
  viewCount: number;
  url: string;
  isLive: boolean;
}

export interface IVideoSource {
  name?: string;
  url: string;
  duration?: number;
  priority?: boolean;
  width?: number;
  height?: number;
  container?: string;
  codec?: string;
  bitrate?: number;
  language?: string;
  requestModifier?: { headers?: Record<string, string> };
}

export interface PlatformVideoDetailsDef extends PlatformVideoDef {
  description: string;
  video: VideoSourceDescriptor;
  live?: HLSSource;
  rating?: { type: string; value?: number };
  subtitles?: unknown[];
}

export interface PlatformChannelDef {
  id: PlatformID;
  name: string;
  thumbnail: string;
  banner: string;
  subscribers: number;
  description: string;
  url: string;
  links?: Record<string, string>;
}

declare global {
  interface PluginSource {
    enable(conf?: PluginConfig, settings?: Record<string, unknown>, savedState?: string): void;
    saveState(): string;
    disable(): void;
    getHome(): VideoPager;
    searchSuggestions(query: string): string[];
    getSearchCapabilities(): {
      types: string[];
      sorts: string[];
      filters: unknown[];
    };
    search(query: string, type?: string, order?: string, filters?: unknown): VideoPager;
    isChannelUrl(url: string): boolean;
    getChannel(url: string): PlatformChannel;
    getChannelContents(url: string, type?: string, order?: string, filters?: unknown): VideoPager;
    isContentDetailsUrl(url: string): boolean;
    getContentDetails(url: string): PlatformVideoDetails;
    getComments(url: string): CommentPager;
    getLiveChatWindow(url: string): LiveChatWindowDescriptor;
  }

  class Thumbnail {
    url: string;
    quality: number;
    constructor(url: string, quality: number);
  }

  class Thumbnails {
    sources: Thumbnail[];
    constructor(thumbnails: Thumbnail[]);
  }

  class PlatformID {
    platform: string;
    value: string;
    pluginId: string;
    constructor(platform: string, value: string, pluginId: string);
  }

  class PlatformAuthorLink {
    id: PlatformID;
    name: string;
    url: string;
    thumbnail?: string;
    subscribers?: number;
    membershipUrl?: string;
    constructor(
      id: PlatformID,
      name: string,
      url: string,
      thumbnail?: string,
      subscribers?: number,
      membershipUrl?: string
    );
  }

  class PlatformVideo implements PlatformVideoDef {
    id: PlatformID;
    name: string;
    thumbnails: Thumbnails;
    author: PlatformAuthorLink;
    uploadDate: number;
    duration: number;
    viewCount: number;
    url: string;
    isLive: boolean;
    constructor(def: PlatformVideoDef);
  }

  class HLSSource implements IVideoSource {
    name?: string;
    url: string;
    duration?: number;
    priority?: boolean;
    language?: string;
    requestModifier?: { headers?: Record<string, string> };
    constructor(def: IVideoSource);
  }

  class DashSource implements IVideoSource {
    name?: string;
    url: string;
    duration?: number;
    priority?: boolean;
    language?: string;
    requestModifier?: { headers?: Record<string, string> };
    constructor(def: IVideoSource);
  }

  class VideoUrlSource implements IVideoSource {
    name?: string;
    url: string;
    duration?: number;
    width?: number;
    height?: number;
    container?: string;
    codec?: string;
    bitrate?: number;
    language?: string;
    requestModifier?: { headers?: Record<string, string> };
    constructor(def: IVideoSource);
  }

  class VideoSourceDescriptor {
    videoSources: IVideoSource[];
    constructor(videoSources: IVideoSource[]);
  }

  class PlatformVideoDetails extends PlatformVideo implements PlatformVideoDetailsDef {
    description: string;
    video: VideoSourceDescriptor;
    live?: HLSSource;
    rating?: { type: string; value?: number };
    subtitles?: unknown[];
    constructor(def: PlatformVideoDetailsDef);
  }

  class PlatformChannel implements PlatformChannelDef {
    id: PlatformID;
    name: string;
    thumbnail: string;
    banner: string;
    subscribers: number;
    description: string;
    url: string;
    links?: Record<string, string>;
    constructor(def: PlatformChannelDef);
  }

  class VideoPager {
    results: PlatformVideo[];
    hasMore: boolean;
    context?: unknown;
    constructor(results: PlatformVideo[], hasMore: boolean, context?: unknown);
  }

  class CommentPager {
    results: unknown[];
    hasMore: boolean;
    context?: unknown;
    constructor(results: unknown[], hasMore: boolean, context?: unknown);
  }

  class ScriptException extends Error {
    constructor(message: string);
  }

  var source: PluginSource;
  var plugin: {
    config: PluginConfig;
    settings: Record<string, unknown>;
  };
  var http: HttpClient;
  var log: (msg: string) => void;
  var IS_TESTING: boolean;
  var bridge:
    | {
        buildVersion?: string;
        buildFlavor?: string;
        log?: (msg: string) => void;
        isLoggedIn?: () => boolean;
      }
    | undefined;

  var Type:
    | {
        Feed: {
          Videos: string;
          Live: string;
          Mixed: string;
        };
        Order: {
          Chronological: string;
          Views: string;
        };
      }
    | undefined;
  var __DEFAULT_PLUGIN_ICON_URL__: string | undefined;
  var __DEFAULT_PLATFORM_ICONS_BASE_URL__: string | undefined;
  var __PLUGIN_ICON_VERSION__: string | undefined;
}
