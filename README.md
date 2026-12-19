# Grayjay Destiny.gg Bigscreen Plugin

A [Grayjay](https://grayjay.app/) source plugin for **`destiny.gg/bigscreen`**, targeting both **Grayjay Android** and **Grayjay Desktop**.

Watch Destiny's live stream(s) and active DGG Bigscreen community embeds with the integrated **DGG WebView live chat** (`https://www.destiny.gg/embed/chat`), using **100% client-side** stream extraction (no backend server required).

## Install in Grayjay

- **Install page & QR code**: <https://espdesign.github.io/grayjay-dgg-plugin/>
- **Direct `config.json` URL**: `https://espdesign.github.io/grayjay-dgg-plugin/config.json`
- **One-tap Android deep link**: `grayjay://plugin/https://espdesign.github.io/grayjay-dgg-plugin/config.json`

## Features

- **Destiny multistream cards**: Pulls live stream status from `https://www.destiny.gg/api/info/stream` and pins each active platform as its own card (e.g., `[YouTube] Destiny`, `[Kick] Destiny`) so you can switch embeds just like on Bigscreen.
- **Community embeds**: Pulls active "what DGG is watching" embeds from `https://vyneer.me/tools/embeds`, sorted by DGG chatter count descending and deduplicated against Destiny's pinned streams.
- **Unsupported platforms stay visible**: Embeds from platforms not yet supported in v1 are still displayed with a `[Platform — Unsupported]` label and show an actionable message with the Bigscreen web link if opened.
- **Search all active embeds**: Home respects the configurable minimum DGG chatter threshold (default `5`), while Search queries across **all** active Bigscreen embeds regardless of chatter count.
- **Direct Bigscreen URLs**: Open or paste `https://www.destiny.gg/bigscreen` (resolves Destiny's primary live stream) or `https://www.destiny.gg/bigscreen#<platform>/<id>` directly in Grayjay.
- **DGG live chat**: Uses `getLiveChatWindow` pointing to `https://www.destiny.gg/embed/chat` for full DGG emotes, combos, flairs, and dark mode. Optional `destiny.gg` login is configured so lurking works immediately and signed-in users can send messages.

### Supported Platforms (v1)

| Platform | Hash format | Resolution method |
| --- | --- | --- |
| **YouTube** | `#youtube/<videoId>` (or `@handle`) | InnerTube `player` API (live HLS + progressive VOD formats) |
| **Kick** | `#kick/<channel>` | Kick public channel API (`playback_url` HLS) |
| **Twitch** | `#twitch/<channel>` | Twitch GQL `PlaybackAccessToken` + Usher HLS |
| **Direct HLS** | `#m3u8/<https://...m3u8>` | Direct passthrough (`HLSSource`) |

> **Note on `allowUrls` and direct `#m3u8/...` streams:** Grayjay's `allowUrls` list restricts `http.GET`/`http.POST` calls made inside `script.js`. Direct HLS playback is handled by Grayjay's native player, so explicit domains keep the plugin tight without triggering the `"everywhere"` security warning.

### Plugin Settings

- **Minimum DGG Chatters (Home)** *(default: `5`)* — Minimum chatter count required for community embeds to appear in the Home feed. Search always shows all active embeds.
- **Show Community Embeds** *(default: `true`)* — Toggle Vyneer community embeds in the Home feed.
- **Show Unsupported Platforms** *(default: `true`)* — Toggle displaying active embeds from unsupported platforms (labeled as unsupported).

## Development

This repo uses [`devenv`](https://devenv.sh/) + `direnv` so Node.js 22 and `npm` load automatically when you enter the directory:

```bash
direnv allow   # once; auto-activates on cd
```

(Or run `devenv shell` if you don't use `direnv`.) Convenience scripts `dev`, `build`, `sign`, and `test-plugin` are also exposed inside the environment.

```bash
npm install
npm run typecheck   # TypeScript type-checking
npm test            # Run Vitest unit tests
npm run build       # Bundle src/index.ts -> dist/script.js + copy config.json & icon.png
npm run sign        # RSA-SHA512 sign dist/script.js -> dist/config.json
npm run dev         # Watch & serve dist/ on port 8080 for Grayjay DevPortal
```

### Testing in Grayjay DevPortal

1. Run `npm run dev`.
2. In Grayjay (Android or Desktop), enable Developer Mode / open **DevPortal**.
3. Load the printed URL (`http://localhost:8080/config.json` on Desktop, or the `http://<LAN-IP>:8080/config.json` URL on Android).
4. The dev server dynamically sets `sourceUrl` to match your request host so relative `./script.js` and `./icon.png` resolve automatically.

## Signing & Publishing

1. Update `sourceUrl` and `repositoryUrl` in `config.template.json` to your GitHub raw / GitHub Pages URL (e.g., `https://raw.githubusercontent.com/<user>/grayjay-dgg-plugin/main/dist/config.json` or Pages URL).
2. Run `npm run build && npm run sign`.
   - On first run, `scripts/sign.mjs` generates `keys/private.pem` (gitignored — keep it safe so Grayjay can verify future updates!).
   - In CI, set the `SIGNING_PRIVATE_KEY` environment variable (PEM or base64-encoded PEM).
3. Publish `dist/config.json`, `dist/script.js`, and `dist/icon.png`.

### Staging / Testing Before Production

Pull requests from this repository and manual `workflow_dispatch` runs deploy a side-by-side staging build to `/staging/` while keeping Production at `/` built exclusively from `main`:

- **Staging install page & QR code**: <https://espdesign.github.io/grayjay-dgg-plugin/staging/>
- **Staging `config.json` URL**: `https://espdesign.github.io/grayjay-dgg-plugin/staging/config.json`
- Installs in Grayjay as **`Destiny.gg Bigscreen (Staging)`** with its own plugin ID (`c7e0a23d-95b4-4f3f-ae2b-6031d4f8b59a`) and monotonically increasing build number (`github.run_number`), so it won't overwrite your production install.
- To build locally for staging: `npm run build:staging` (outputs to `dist-staging/`).

> **GitHub Environment note:** The `github-pages` environment's deployment branch policy currently only allows `main`. To let PRs deploy `/staging/` automatically, allow your PR/feature branches in **Settings → Environments → github-pages**. Otherwise, run the workflow manually from `main` via **Actions → Deploy Grayjay Plugin to GitHub Pages → Run workflow** and pass your branch/tag/SHA in `staging_ref`.

## Adding a New Platform Extractor

1. Create `src/extractors/<platform>.ts` implementing `StreamExtractor` from `src/extractors/types.ts`.
2. Register it in `EXTRACTOR_REGISTRY` in `src/extractors/index.ts`.
3. Add the platform key to `SUPPORTED_PLATFORMS` in `src/config.ts` (and any alias normalization in `src/url.ts`).
4. Add any required API domains to `allowUrls` in `config.template.json`.
5. Add unit tests in `tests/extractors.test.ts`.
