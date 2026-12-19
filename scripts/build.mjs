import fs from "node:fs";
import path from "node:path";
import esbuild from "esbuild";
import QRCode from "qrcode";
import { generateIconPng } from "./generate-icon.mjs";

const rootDir = path.resolve(process.cwd());
const distDir = path.join(rootDir, "dist");
const iconSrc = path.join(rootDir, "assets", "icon.png");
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

  const template = fs.readFileSync(configTemplatePath, "utf8");
  const config = JSON.parse(template);
  config.scriptSignature = "";
  config.scriptPublicKey = "";
  fs.writeFileSync(path.join(distDir, "config.json"), JSON.stringify(config, null, 2) + "\n");

  fs.writeFileSync(path.join(distDir, ".nojekyll"), "");

  if (fs.existsSync(pageTemplatePath)) {
    const pkg = JSON.parse(fs.readFileSync(packageJsonPath, "utf8"));
    const configUrl = config.sourceUrl;
    const deepLink = `grayjay://plugin/${configUrl}`;
    const qrSvg = await QRCode.toString(configUrl, {
      type: "svg",
      margin: 2,
      width: 220,
    });
    const html = fs
      .readFileSync(pageTemplatePath, "utf8")
      .replaceAll("{{VERSION}}", String(config.version))
      .replaceAll("{{SEMVER}}", String(pkg.version))
      .replaceAll("{{CONFIG_URL}}", configUrl)
      .replaceAll("{{DEEP_LINK}}", deepLink)
      .replaceAll("{{QR_SVG}}", qrSvg);
    fs.writeFileSync(path.join(distDir, "index.html"), html);
  }
}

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
};

export async function buildOnce() {
  await copyStaticAssets();
  await esbuild.build(buildOptions);
  console.log("Built dist/script.js, dist/config.json, dist/icon.png, and dist/index.html");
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
