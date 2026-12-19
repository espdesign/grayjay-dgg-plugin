import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { startWatch } from "./build.mjs";

const port = Number(process.env.PORT || 8080);
const distDir = path.resolve(process.cwd(), "dist");

const MIME_TYPES = {
  ".json": "application/json; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".html": "text/html; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

function getLanAddresses() {
  const addresses = [];
  const interfaces = os.networkInterfaces();
  for (const entries of Object.values(interfaces)) {
    if (!entries) continue;
    for (const entry of entries) {
      if (entry.family === "IPv4" && !entry.internal) {
        addresses.push(entry.address);
      }
    }
  }
  return addresses;
}

await startWatch();

const server = http.createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "*");
  res.setHeader("Cache-Control", "no-store");

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  const reqUrl = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const relPath = reqUrl.pathname === "/" ? "/config.json" : reqUrl.pathname;
  const safePath = path.normalize(relPath).replace(/^(\.\.(\/|\\|$))+/, "");
  const filePath = path.join(distDir, safePath);

  if (!filePath.startsWith(distDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }

  const ext = path.extname(filePath);
  const contentType = MIME_TYPES[ext] || "application/octet-stream";

  if (path.basename(filePath) === "config.json") {
    const config = JSON.parse(fs.readFileSync(filePath, "utf8"));
    const host = req.headers.host || `localhost:${port}`;
    config.sourceUrl = `http://${host}/config.json`;
    res.writeHead(200, { "Content-Type": contentType });
    res.end(JSON.stringify(config, null, 2) + "\n");
    return;
  }

  res.writeHead(200, { "Content-Type": contentType });
  fs.createReadStream(filePath).pipe(res);
});

server.listen(port, "0.0.0.0", () => {
  console.log(`\nGrayjay DGG Bigscreen dev server running on port ${port}:`);
  console.log(`  Local: http://localhost:${port}/config.json`);
  for (const addr of getLanAddresses()) {
    console.log(`  LAN:   http://${addr}:${port}/config.json`);
  }
  console.log("\nLoad the URL above in Grayjay DevPortal (Android or Desktop).\n");
});
