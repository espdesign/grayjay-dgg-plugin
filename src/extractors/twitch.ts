import {
  TWITCH_CLIENT_ID,
  TWITCH_GQL_URL,
  TWITCH_USHER_URL,
  throwScriptError,
} from "../config";
import type { BigscreenItem } from "../dgg";
import type { ExtractedStream, StreamExtractor } from "./types";

interface TwitchGqlResponse {
  data?: {
    streamPlaybackAccessToken?: {
      value?: string;
      signature?: string;
    } | null;
    user?: {
      displayName?: string;
      profileImageURL?: string;
      description?: string;
      stream?: {
        title?: string;
        viewersCount?: number;
        game?: { name?: string } | null;
        previewImageURL?: string;
      } | null;
    } | null;
  };
  errors?: Array<{ message?: string }>;
}

const TWITCH_STREAM_QUERY = `
query DggBigscreenTwitchStream($login: String!) {
  streamPlaybackAccessToken(
    channelName: $login
    params: { platform: "web", playerBackend: "mediaplayer", playerType: "embed" }
  ) {
    value
    signature
  }
  user(login: $login) {
    displayName
    profileImageURL(width: 300)
    description
    stream {
      title
      viewersCount
      game {
        name
      }
      previewImageURL(width: 640, height: 360)
    }
  }
}
`;

export const twitchExtractor: StreamExtractor = {
  platform: "twitch",

  extract(id: string, item?: BigscreenItem): ExtractedStream {
    const login = id.trim().toLowerCase().replace(/^@/, "");
    if (!login) {
      throwScriptError("Missing Twitch channel name.");
    }

    const response = http.POST(
      TWITCH_GQL_URL,
      JSON.stringify({
        query: TWITCH_STREAM_QUERY,
        variables: { login },
      }),
      {
        "Client-ID": TWITCH_CLIENT_ID,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      false
    );

    if (!response.isOk) {
      throwScriptError(`Failed to query Twitch GQL for "${login}" (HTTP ${response.code}).`);
    }

    let parsed: TwitchGqlResponse;
    try {
      parsed = JSON.parse(response.body) as TwitchGqlResponse;
    } catch {
      throwScriptError(`Twitch GQL returned invalid JSON for "${login}".`);
    }

    const user = parsed.data?.user;
    if (!user) {
      throwScriptError(`Twitch channel "${login}" was not found.`);
    }

    const stream = user.stream;
    if (!stream) {
      throwScriptError(`Twitch channel "${user.displayName || login}" is currently offline.`);
    }

    const tokenObj = parsed.data?.streamPlaybackAccessToken;
    if (!tokenObj?.value || !tokenObj?.signature) {
      const gqlError = parsed.errors?.[0]?.message;
      throwScriptError(
        `Could not obtain Twitch playback token for "${login}"${gqlError ? `: ${gqlError}` : "."}`
      );
    }

    const randomP = Math.floor(Math.random() * 999999);
    const usherUrl =
      `${TWITCH_USHER_URL}/${encodeURIComponent(login)}.m3u8` +
      `?allow_source=true&allow_audio_only=true&fast_bread=true` +
      `&p=${randomP}` +
      `&sig=${encodeURIComponent(tokenObj.signature)}` +
      `&token=${encodeURIComponent(tokenObj.value)}`;

    const authorName = user.displayName || item?.channelName || login;
    const title = stream.title || item?.title || `${authorName} on Twitch`;
    const descriptionParts = [title];
    if (stream.game?.name) descriptionParts.push(`Category: ${stream.game.name}`);
    if (user.description) descriptionParts.push(user.description);

    return {
      title,
      authorName,
      authorAvatar: user.profileImageURL || undefined,
      thumbnailUrl: stream.previewImageURL || item?.thumbnailUrl,
      description: descriptionParts.join("\n\n"),
      isLive: true,
      viewCount: stream.viewersCount ?? item?.viewers ?? 0,
      duration: 0,
      hlsUrl: usherUrl,
    };
  },
};
