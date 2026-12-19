<div align="center">

<img src="./assets/icon.png" width="120" height="120" alt="Destiny.gg Bigscreen plugin icon" />

# Destiny.gg Bigscreen for Grayjay

**Watch Destiny's livestreams and active DGG Bigscreen community embeds with integrated DGG chat.**

100% client-side [Grayjay](https://grayjay.app/) source plugin for **Android** & **Desktop** — no backend server required.

[![Deploy](https://github.com/espdesign/grayjay-dgg-plugin/actions/workflows/deploy.yml/badge.svg)](https://github.com/espdesign/grayjay-dgg-plugin/actions/workflows/deploy.yml)
[![Grayjay](https://img.shields.io/badge/Grayjay-Android%20%26%20Desktop-3d9bff)](https://grayjay.app/)
[![Version](https://img.shields.io/badge/version-v0.1.5-1e40af)](https://github.com/espdesign/grayjay-dgg-plugin/releases)

**[Install Production](https://espdesign.github.io/grayjay-dgg-plugin/)** &bull; **[Install Staging](https://espdesign.github.io/grayjay-dgg-plugin/staging/)** &bull; **[Open PRs](https://github.com/espdesign/grayjay-dgg-plugin/pulls)**

</div>

---

## Install in Grayjay

| Channel | Install Page & QR Code | Direct `config.json` URL |
| --- | --- | --- |
| **Production** (`main`) | <https://espdesign.github.io/grayjay-dgg-plugin/> | `https://espdesign.github.io/grayjay-dgg-plugin/config.json` |
| **Staging** (PR preview) | <https://espdesign.github.io/grayjay-dgg-plugin/staging/> | `https://espdesign.github.io/grayjay-dgg-plugin/staging/config.json` |

- **One-tap Android deep link (Production):** `grayjay://plugin/https://espdesign.github.io/grayjay-dgg-plugin/config.json`
- Staging installs side-by-side as **`Destiny.gg Bigscreen (Staging)`** with its own plugin ID, so it will never overwrite your production install.

## Features

- **Destiny multistream cards** — Pulls live stream status from `https://www.destiny.gg/api/info/stream` (with WebSocket `dggApi:streamInfo` fallback) and pins each active platform as its own card so you can switch embeds just like on Bigscreen.
- **Live community embeds** — Connects to `wss://live.destiny.gg` for the live `dggApi:embeds` feed (falling back to `https://vyneer.me/tools/embeds` if not yet received), sorted by active DGG chatters and deduplicated against Destiny's pinned streams.
- **Clean cards & DGG chatter counts** — Stream titles stay clean (no platform or chatter-count clutter), the author line displays `Channel · Platform` with the `dggL` plugin icon (so DGG Bigscreen cards stand out cleanly in a mixed Home feed), and Grayjay's live count shows active DGG chatters (falling back to platform viewers when unavailable).
- **Unsupported platforms stay visible** — Active embeds from unsupported platforms are still shown with a `[Platform — Unsupported]` prefix and an actionable Bigscreen web link if opened.
- **Search all active embeds** — Home respects your minimum DGG chatter threshold (default `1`), while Search always queries across **all** active Bigscreen embeds.
- **Direct Bigscreen URLs** — Open or paste `https://www.destiny.gg/bigscreen` (resolves Destiny's primary live stream) or `https://www.destiny.gg/bigscreen#<platform>/<id>` directly in Grayjay.
- **DGG live chat & watching status** — Uses `getLiveChatWindow` pointing to `https://www.destiny.gg/embed/chat` for full DGG emotes, combos, flairs, and dark mode, with optional `destiny.gg` login and live `watching` status sync over `wss://live.destiny.gg`.

## Supported Platforms

| Platform | Hash format | Resolution method |
| --- | --- | --- |
| <img src="./assets/icons/youtube.png" width="16" height="16" alt="" align="absmiddle" /> **YouTube** | `#youtube/<videoId>` (or `@handle`) | InnerTube `player` API (live HLS + progressive VOD formats) |
| <img src="./assets/icons/kick.png" width="16" height="16" alt="" align="absmiddle" /> **Kick** | `#kick/<channel>` | Kick public channel API (`playback_url` HLS) |
| <img src="./assets/icons/twitch.png" width="16" height="16" alt="" align="absmiddle" /> **Twitch** | `#twitch/<channel>` | Twitch GQL `PlaybackAccessToken` + Usher HLS |
| <img src="./assets/icons/linkers.png" width="16" height="16" alt="" align="absmiddle" /> **Linkers** | `#linkers/<channel>` | Linkers public bootstrap API (`master.m3u8` HLS) |
| <img src="./assets/icons/m3u8.png" width="16" height="16" alt="" align="absmiddle" /> **Direct HLS** | `#m3u8/<https://...m3u8>` | Direct passthrough (`HLSSource`) |

> **Note on `allowUrls` and direct `#m3u8/...` streams:** Grayjay's `allowUrls` list restricts `http.GET`/`http.POST` calls made inside `script.js`. Direct HLS playback is handled by Grayjay's native player, so explicit domains keep the plugin tight without triggering the `"everywhere"` security warning.

## Plugin Settings

| Setting | Default | Description |
| --- | --- | --- |
| **Minimum DGG Chatters (Home)** | `1` | Minimum chatter count required for community embeds to appear in the Home feed. Search always shows all active embeds. |
| **Show Community Embeds** | `true` | Toggle active community embeds (`dggApi:embeds` with Vyneer fallback) in the Home feed. |
| **Show Unsupported Platforms** | `true` | Toggle displaying active embeds from unsupported platforms (labeled as unsupported). |

## Development

This repo uses [`devenv`](https://devenv.sh/) + `direnv` so Node.js 22 and `npm` load automatically when you enter the directory:

```bash
direnv allow   # once; auto-activates on cd
```

(Or run `devenv shell` if you don't use `direnv`.)

```bash
npm install
npm run typecheck      # TypeScript type-checking
npm test               # Run Vitest unit & integration tests
npm run build          # Bundle production build -> dist/
npm run build:staging  # Bundle staging build -> dist-staging/
npm run sign           # RSA-SHA512 sign dist/script.js -> dist/config.json
npm run dev            # Watch & serve dist/ on port 8080 for Grayjay DevPortal
```

To regenerate the per-platform PNG badges in `assets/icons/`:

```bash
node scripts/generate-platform-icons.mjs
```

### Testing in Grayjay DevPortal

1. Run `npm run dev`.
2. In Grayjay (Android or Desktop), enable Developer Mode / open **DevPortal**.
3. Load the printed URL (`http://localhost:8080/config.json` on Desktop, or the `http://<LAN-IP>:8080/config.json` URL on Android).
4. The dev server dynamically sets `sourceUrl` to match your request host so relative `./script.js`, `./icon.png`, and `./icons/*.png` resolve automatically.

## Signing & Publishing

1. Update `sourceUrl` and `repositoryUrl` in `config.template.json` to your GitHub Pages URL.
2. Run `npm run build && npm run sign`.
   - On first run, `scripts/sign.mjs` generates `keys/private.pem` (gitignored — keep it safe so Grayjay can verify future updates!).
   - In CI, set the `SIGNING_PRIVATE_KEY` environment variable (PEM or base64-encoded PEM).
3. Publish `dist/config.json`, `dist/script.js`, `dist/icon.png`, and `dist/icons/`.

### Staging / Testing Before Production

Pull requests from this repository and manual `workflow_dispatch` runs automatically deploy a side-by-side staging build to `/staging/` while keeping Production at `/` built exclusively from `main`:

- **Staging install page & QR code:** <https://espdesign.github.io/grayjay-dgg-plugin/staging/>
- **Staging `config.json` URL:** `https://espdesign.github.io/grayjay-dgg-plugin/staging/config.json`
- Installs as **`Destiny.gg Bigscreen (Staging)`** with plugin ID `c7e0a23d-95b4-4f3f-ae2b-6031d4f8b59a` and a monotonically increasing build number (`github.run_number`).
- To deploy a specific ref manually, run **Actions → Deploy Grayjay Plugin to GitHub Pages → Run workflow** and pass your branch, tag, or commit SHA in `staging_ref`.

## Adding a New Platform Extractor

1. Create `src/extractors/<platform>.ts` implementing `StreamExtractor` from `src/extractors/types.ts`.
2. Register it in `EXTRACTOR_REGISTRY` in `src/extractors/index.ts`.
3. Add the platform key to `SUPPORTED_PLATFORMS` and `PLATFORM_DISPLAY_NAMES` in `src/config.ts` (and any alias normalization in `src/url.ts`).
4. Add any required API domains to `allowUrls` in `config.template.json`.
5. Optionally add a badge renderer to `scripts/generate-platform-icons.mjs` and register it in `PLATFORM_ICON_FILES` in `src/config.ts`.
6. Add unit tests in `tests/extractors.test.ts`.
