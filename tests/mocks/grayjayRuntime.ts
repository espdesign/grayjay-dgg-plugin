export interface MockHttpResponse {
  isOk: boolean;
  code: number;
  body: string;
  headers?: Record<string, string | string[]>;
}

export type MockHttpHandler = (
  method: "GET" | "POST",
  url: string,
  body?: string,
  headers?: Record<string, string>
) => MockHttpResponse;

export interface MockSocketRecord {
  url: string;
  headers?: Record<string, string>;
  useAuth?: boolean;
  sent: string[];
  closed: boolean;
  open: boolean;
  handlers: {
    open?: () => void;
    message?: (msg: string) => void;
    closing?: () => void;
    closed?: () => void;
    failure?: (err: string) => void;
  };
  triggerOpen(): void;
  triggerMessage(data: unknown): void;
  triggerClosed(): void;
  triggerFailure(err: string): void;
}

export function installMockGrayjayGlobals(
  httpHandler?: MockHttpHandler,
  options?: { sockets?: MockSocketRecord[]; socketThrows?: Error; isOpenAsProperty?: boolean }
): void {
  const g = globalThis as Record<string, unknown>;

  class MockThumbnail {
    constructor(public url: string, public quality: number) {}
  }

  class MockThumbnails {
    constructor(public sources: MockThumbnail[]) {}
  }

  class MockPlatformID {
    constructor(public platform: string, public value: string, public pluginId: string) {}
  }

  class MockPlatformAuthorLink {
    constructor(
      public id: MockPlatformID,
      public name: string,
      public url: string,
      public thumbnail?: string,
      public subscribers?: number,
      public membershipUrl?: string
    ) {}
  }

  class MockPlatformVideo {
    id!: MockPlatformID;
    name!: string;
    thumbnails!: MockThumbnails;
    author!: MockPlatformAuthorLink;
    uploadDate!: number;
    duration!: number;
    viewCount!: number;
    url!: string;
    isLive!: boolean;
    constructor(def: Record<string, unknown>) {
      Object.assign(this, def);
    }
  }

  class MockHLSSource {
    url!: string;
    name?: string;
    duration?: number;
    priority?: boolean;
    requestModifier?: { headers?: Record<string, string> };
    constructor(def: Record<string, unknown>) {
      Object.assign(this, def);
    }
  }

  class MockDashSource {
    url!: string;
    name?: string;
    duration?: number;
    priority?: boolean;
    requestModifier?: { headers?: Record<string, string> };
    constructor(def: Record<string, unknown>) {
      Object.assign(this, def);
    }
  }

  class MockVideoUrlSource {
    url!: string;
    name?: string;
    width?: number;
    height?: number;
    container?: string;
    codec?: string;
    bitrate?: number;
    duration?: number;
    constructor(def: Record<string, unknown>) {
      Object.assign(this, def);
    }
  }

  class MockVideoSourceDescriptor {
    constructor(public videoSources: unknown[]) {}
  }

  class MockPlatformVideoDetails extends MockPlatformVideo {
    description!: string;
    video!: MockVideoSourceDescriptor;
    live?: MockHLSSource;
    subtitles?: unknown[];
    constructor(def: Record<string, unknown>) {
      super(def);
    }
  }

  class MockPlatformChannel {
    id!: MockPlatformID;
    name!: string;
    thumbnail!: string;
    banner!: string;
    subscribers!: number;
    description!: string;
    url!: string;
    links?: Record<string, string>;
    constructor(def: Record<string, unknown>) {
      Object.assign(this, def);
    }
  }

  class MockVideoPager {
    constructor(
      public results: MockPlatformVideo[],
      public hasMore: boolean,
      public context?: unknown
    ) {}
  }

  class MockCommentPager {
    constructor(
      public results: unknown[],
      public hasMore: boolean,
      public context?: unknown
    ) {}
  }

  class MockScriptException extends Error {
    constructor(message: string) {
      super(message);
      this.name = "ScriptException";
    }
  }

  g.Thumbnail = MockThumbnail;
  g.Thumbnails = MockThumbnails;
  g.PlatformID = MockPlatformID;
  g.PlatformAuthorLink = MockPlatformAuthorLink;
  g.PlatformVideo = MockPlatformVideo;
  g.PlatformVideoDetails = MockPlatformVideoDetails;
  g.PlatformChannel = MockPlatformChannel;
  g.HLSSource = MockHLSSource;
  g.DashSource = MockDashSource;
  g.VideoUrlSource = MockVideoUrlSource;
  g.VideoSourceDescriptor = MockVideoSourceDescriptor;
  g.VideoPager = MockVideoPager;
  g.CommentPager = MockCommentPager;
  g.ScriptException = MockScriptException;
  g.IS_TESTING = true;
  g.log = () => {};
  g.Type = {
    Feed: { Videos: "VIDEOS", Live: "LIVE", Mixed: "MIXED" },
    Order: { Chronological: "CHRONOLOGICAL", Views: "VIEWS" },
  };
  g.plugin = {
    config: { id: "test-plugin-id", name: "Destiny.gg Bigscreen" },
    settings: {},
  };
  g.source = {};
  const httpObj: Record<string, unknown> = {
    GET(url: string, headers?: Record<string, string>) {
      if (!httpHandler) {
        return { isOk: false, code: 500, body: "", headers: {} };
      }
      const res = httpHandler("GET", url, undefined, headers);
      return { ...res, headers: res.headers ?? {} };
    },
    POST(url: string, body: string, headers?: Record<string, string>) {
      if (!httpHandler) {
        return { isOk: false, code: 500, body: "", headers: {} };
      }
      const res = httpHandler("POST", url, body, headers);
      return { ...res, headers: res.headers ?? {} };
    },
  };

  if (options?.sockets || options?.socketThrows) {
    httpObj.socket = (url: string, headers?: Record<string, string>, useAuth?: boolean) => {
      if (options.socketThrows) {
        throw options.socketThrows;
      }
      const record: MockSocketRecord = {
        url,
        headers,
        useAuth,
        sent: [],
        closed: false,
        open: false,
        handlers: {},
        triggerOpen() {
          record.open = true;
          record.handlers.open?.();
        },
        triggerMessage(data: unknown) {
          record.handlers.message?.(typeof data === "string" ? data : JSON.stringify(data));
        },
        triggerClosed() {
          record.open = false;
          record.closed = true;
          record.handlers.closed?.();
        },
        triggerFailure(err: string) {
          record.open = false;
          record.handlers.failure?.(err);
        },
      };
      options.sockets?.push(record);
      const socketApi: Record<string, unknown> = {
        connect(handlers: MockSocketRecord["handlers"]) {
          record.handlers = handlers;
        },
        send(msg: string) {
          record.sent.push(msg);
        },
        close() {
          record.open = false;
          record.closed = true;
          record.handlers.closed?.();
        },
      };
      if (options.isOpenAsProperty) {
        Object.defineProperty(socketApi, "isOpen", {
          get: () => record.open && !record.closed,
        });
      } else {
        socketApi.isOpen = () => record.open && !record.closed;
      }
      return socketApi;
    };
  }

  g.http = httpObj;
}
