import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const SIZE = 128;

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) {
    crc ^= buffer[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function writePng(outputPath, renderPixel) {
  const raw = Buffer.alloc(SIZE * (SIZE * 4 + 1));

  // 2x2 supersampling for crisp anti-aliased edges
  const offsets = [0.25, 0.75];
  for (let y = 0; y < SIZE; y++) {
    const rowStart = y * (SIZE * 4 + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < SIZE; x++) {
      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      let aSum = 0;
      for (const oy of offsets) {
        for (const ox of offsets) {
          const [r, g, b, a] = renderPixel(x + ox, y + oy);
          rSum += r * (a / 255);
          gSum += g * (a / 255);
          bSum += b * (a / 255);
          aSum += a;
        }
      }
      const idx = rowStart + 1 + x * 4;
      const aAvg = aSum / 4;
      if (aAvg > 0) {
        raw[idx] = Math.round(rSum / (aSum / 255));
        raw[idx + 1] = Math.round(gSum / (aSum / 255));
        raw[idx + 2] = Math.round(bSum / (aSum / 255));
        raw[idx + 3] = Math.round(aAvg);
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(SIZE, 0);
  ihdr.writeUInt32BE(SIZE, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw);
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    makeChunk("IHDR", ihdr),
    makeChunk("IDAT", idat),
    makeChunk("IEND", Buffer.alloc(0)),
  ]);

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, png);
}

function insideRoundedRect(x, y, left, top, right, bottom, radius) {
  const cx = Math.min(Math.max(x, left + radius), right - radius);
  const cy = Math.min(Math.max(y, top + radius), bottom - radius);
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= radius * radius;
}

function insideCircle(x, y, cx, cy, r) {
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= r * r;
}

function insideTriangle(px, py, ax, ay, bx, by, cx, cy) {
  const d1 = (px - bx) * (ay - by) - (ax - bx) * (py - by);
  const d2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy);
  const d3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay);
  const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
  const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(hasNeg && hasPos);
}

function insideRect(x, y, left, top, right, bottom) {
  return x >= left && x <= right && y >= top && y <= bottom;
}

function insideBadge(x, y) {
  return insideRoundedRect(x, y, 0, 0, SIZE, SIZE, 28);
}

const WHITE = [255, 255, 255, 255];
const TRANSPARENT = [0, 0, 0, 0];

const PLATFORM_RENDERERS = {
  youtube(x, y) {
    if (!insideBadge(x, y)) return TRANSPARENT;
    if (insideRoundedRect(x, y, 18, 32, 110, 96, 17)) {
      if (insideTriangle(x, y, 54, 49, 54, 79, 82, 64)) return WHITE;
      return [255, 0, 0, 255];
    }
    return [11, 14, 15, 255];
  },

  kick(x, y) {
    if (!insideBadge(x, y)) return TRANSPARENT;
    // Blocky geometric Kick "K" on near-black background
    const stem = insideRect(x, y, 30, 24, 52, 104);
    const mid = insideRect(x, y, 52, 52, 72, 76);
    const upper = insideRect(x, y, 64, 34, 82, 56) || insideRect(x, y, 76, 24, 98, 46);
    const lower = insideRect(x, y, 64, 72, 82, 94) || insideRect(x, y, 76, 82, 98, 104);
    if (stem || mid || upper || lower) return [83, 252, 24, 255];
    return [11, 14, 15, 255];
  },

  twitch(x, y) {
    if (!insideBadge(x, y)) return TRANSPARENT;
    // Speech bubble shape with bottom-left notch + two eye bars
    const outer =
      insideRoundedRect(x, y, 24, 22, 104, 86, 6) ||
      insideTriangle(x, y, 42, 84, 62, 84, 42, 106);
    const innerCut = insideRoundedRect(x, y, 34, 32, 94, 74, 3);
    const leftEye = insideRect(x, y, 52, 42, 61, 63);
    const rightEye = insideRect(x, y, 71, 42, 80, 63);
    if (leftEye || rightEye) return WHITE;
    if (innerCut) return [145, 70, 255, 255];
    if (outer) return WHITE;
    return [145, 70, 255, 255];
  },

  linkers(x, y) {
    if (!insideBadge(x, y)) return TRANSPARENT;
    // Connected node graph / link glyph on violet badge
    const dx1 = x - 44;
    const dy1 = y - 80;
    const dx2 = x - 64;
    const dy2 = y - 44;
    const dx3 = x - 88;
    const dy3 = y - 78;

    const line = (ax, ay, bx, by, w) => {
      const vx = bx - ax;
      const vy = by - ay;
      const lenSq = vx * vx + vy * vy;
      const t = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / lenSq));
      const px = ax + t * vx;
      const py = ay + t * vy;
      return (x - px) ** 2 + (y - py) ** 2 <= w * w;
    };

    const nodes =
      dx1 * dx1 + dy1 * dy1 <= 14 * 14 ||
      dx2 * dx2 + dy2 * dy2 <= 14 * 14 ||
      dx3 * dx3 + dy3 * dy3 <= 14 * 14;
    const edges =
      line(44, 80, 64, 44, 5.5) ||
      line(64, 44, 88, 78, 5.5) ||
      line(44, 80, 88, 78, 5.5);
    const hole =
      dx1 * dx1 + dy1 * dy1 <= 6 * 6 ||
      dx2 * dx2 + dy2 * dy2 <= 6 * 6 ||
      dx3 * dx3 + dy3 * dy3 <= 6 * 6;
    if (hole) return [124, 58, 237, 255];
    if (nodes || edges) return WHITE;
    return [124, 58, 237, 255];
  },

  m3u8(x, y) {
    if (!insideBadge(x, y)) return TRANSPARENT;
    // Broadcast tower dot + symmetric signal arcs
    const cx = 64;
    const cy = 66;
    const d = Math.hypot(x - cx, y - cy);
    const center = insideCircle(x, y, cx, cy, 11);
    const inArcAngle = Math.abs(x - cx) >= Math.abs(y - cy) * 0.55;
    const ring1 = d >= 21 && d <= 29 && inArcAngle;
    const ring2 = d >= 37 && d <= 45 && inArcAngle;
    if (center || ring1 || ring2) return WHITE;
    return [14, 165, 233, 255];
  },

  rumble(x, y) {
    if (!insideBadge(x, y)) return TRANSPARENT;
    if (insideTriangle(x, y, 48, 36, 48, 92, 92, 64)) return WHITE;
    return [133, 199, 66, 255];
  },
};

export function generatePlatformIcons(outputDir) {
  fs.mkdirSync(outputDir, { recursive: true });
  for (const [name, renderer] of Object.entries(PLATFORM_RENDERERS)) {
    writePng(path.join(outputDir, `${name}.png`), renderer);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const out = path.resolve(process.cwd(), "assets/icons");
  generatePlatformIcons(out);
  console.log(`Generated platform icons in ${out}`);
}
