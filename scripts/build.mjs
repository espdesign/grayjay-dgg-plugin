import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import esbuild from "esbuild";
import QRCode from "qrcode";
import { generateIconPng } from "./generate-icon.mjs";
import { generatePlatformIcons } from "./generate-platform-icons.mjs";

function getArgValue(flag) {
  const prefix = `${flag}=`;
  const match = process.argv.find((arg) => arg.startsWith(prefix));
  return match ? match.slice(prefix.length) : undefined;
}

const STAGING_PLUGIN_ID = "c7e0a23d-95b4-4f3f-ae2b-6031d4f8b59a";

const rootDir = path.resolve(process.cwd());
const channelRaw = (getArgValue("--channel") || process.env.PLUGIN_CHANNEL || "production").toLowerCase();
const channel = channelRaw === "staging" ? "staging" : "production";
const outDirArg = getArgValue("--out-dir") || process.env.OUT_DIR || "dist";
const distDir = path.resolve(rootDir, outDirArg);
const versionOverrideRaw = getArgValue("--version") || process.env.PLUGIN_VERSION_OVERRIDE;
const versionOverride =
  versionOverrideRaw && /^\d+$/.test(versionOverrideRaw) && Number(versionOverrideRaw) > 0
    ? Number(versionOverrideRaw)
    : undefined;

const iconSrc = path.join(rootDir, "assets", "icon.png");
const platformIconsSrcDir = path.join(rootDir, "assets", "icons");
const configTemplatePath = path.join(rootDir, "config.template.json");
const pageTemplatePath = path.join(rootDir, "pages", "index.html");
const packageJsonPath = path.join(rootDir, "package.json");
const isWatch = process.argv.includes("--watch");

async function copyStaticAssets() {
  fs.mkdirSync(distDir, { recursive: true });

  if (!fs.existsSync(iconSrc)) {
    generateIconPng(iconSrc);
  }
  fs.copyFileSync(iconSrc, path.join(distDir, "icon.png"));

  if (!fs.existsSync(platformIconsSrcDir)) {
    generatePlatformIcons(platformIconsSrcDir);
  }
  const iconsDestDir = path.join(distDir, "icons");
  fs.mkdirSync(iconsDestDir, { recursive: true });
  for (const file of fs.readdirSync(platformIconsSrcDir)) {
    if (file.endsWith(".png")) {
      fs.copyFileSync(path.join(platformIconsSrcDir, file), path.join(iconsDestDir, file));
    }
  }

  const template = fs.readFileSync(configTemplatePath, "utf8");
  const config = JSON.parse(template);
  if (channel === "staging") {
    config.id = STAGING_PLUGIN_ID;
    config.name = `${config.name} (Staging)`;
    config.sourceUrl = config.sourceUrl.replace(/\/config\.json$/, "/staging/config.json");
  }
  if (versionOverride !== undefined) {
    config.version = versionOverride;
  }
  config.scriptSignature = "";
  config.scriptPublicKey = "";
  fs.writeFileSync(path.join(distDir, "config.json"), JSON.stringify(config, null, 2) + "\n");

  fs.writeFileSync(path.join(distDir, ".nojekyll"), "");

  if (fs.existsSync(pageTemplatePath)) {
    const pkg = JSON.parse(fs.readFileSync(packageJsonPath, "utf8"));
    const configUrl = config.sourceUrl;
    const deepLink = `grayjay://plugin/${configUrl}`;
    const channelTitleSuffix = channel === "staging" ? " (Staging)" : "";
    const channelBadge =
      channel === "staging"
        ? `STAGING &middot; v${pkg.version} &middot; build ${config.version}`
        : `v${pkg.version} &middot; build ${config.version}`;
    const qrSvg = await QRCode.toString(configUrl, {
      type: "svg",
      margin: 2,
      width: 220,
    });
    const html = fs
      .readFileSync(pageTemplatePath, "utf8")
      .replaceAll("{{CHANNEL_TITLE_SUFFIX}}", channelTitleSuffix)
      .replaceAll("{{CHANNEL_BADGE}}", channelBadge)
      .replaceAll("{{VERSION}}", String(config.version))
      .replaceAll("{{SEMVER}}", String(pkg.version))
      .replaceAll("{{CONFIG_URL}}", configUrl)
      .replaceAll("{{DEEP_LINK}}", deepLink)
      .replaceAll("{{QR_SVG}}", qrSvg);
    fs.writeFileSync(path.join(distDir, "index.html"), html);
  }
}

const templateConfigForDefine = JSON.parse(fs.readFileSync(configTemplatePath, "utf8"));
const baseSourceUrl = String(templateConfigForDefine.sourceUrl || "").replace(
  /\/config\.json$/,
  channel === "staging" ? "/staging" : ""
);
const iconHash = fs.existsSync(iconSrc)
  ? crypto.createHash("sha256").update(fs.readFileSync(iconSrc)).digest("hex").slice(0, 8)
  : "";

const buildOptions = {
  entryPoints: [path.join(rootDir, "src", "index.ts")],
  bundle: true,
  format: "iife",
  platform: "neutral",
  target: ["es2020"],
  outfile: path.join(distDir, "script.js"),
  charset: "utf8",
  logLevel: "info",
  legalComments: "none",
  define: {
    __DEFAULT_PLUGIN_ICON_URL__: JSON.stringify(
      iconHash ? `${baseSourceUrl}/icon.png?v=${iconHash}` : `${baseSourceUrl}/icon.png`
    ),
    __DEFAULT_PLATFORM_ICONS_BASE_URL__: JSON.stringify(`${baseSourceUrl}/icons`),
    __PLUGIN_ICON_VERSION__: JSON.stringify(iconHash),
  },
};

export async function buildOnce() {
  await copyStaticAssets();
  await esbuild.build(buildOptions);
  const relOut = path.relative(rootDir, distDir) || ".";
  console.log(
    `Built [${channel}] ${relOut}/script.js, ${relOut}/config.json, ${relOut}/icon.png, and ${relOut}/index.html`
  );
}

export async function startWatch() {
  await copyStaticAssets();
  const ctx = await esbuild.context({
    ...buildOptions,
    plugins: [
      {
        name: "copy-static-on-rebuild",
        setup(build) {
          build.onEnd(async (result) => {
            if (result.errors.length === 0) {
              await copyStaticAssets();
            }
          });
        },
      },
    ],
  });
  await ctx.watch();
  console.log("Watching src/ for changes...");
  return ctx;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (isWatch) {
    await startWatch();
  } else {
    await buildOnce();
  }
}
