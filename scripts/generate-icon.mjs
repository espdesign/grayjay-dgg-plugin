import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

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

function lerp(a, b, t) {
  return Math.round(a + (b - a) * t);
}

function insideRoundedRect(x, y, left, top, right, bottom, radius) {
  const cx = Math.min(Math.max(x, left + radius), right - radius);
  const cy = Math.min(Math.max(y, top + radius), bottom - radius);
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= radius * radius;
}

function insideTriangle(px, py, ax, ay, bx, by, cx, cy) {
  const d1 = (px - bx) * (ay - by) - (ax - bx) * (py - by);
  const d2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy);
  const d3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay);
  const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
  const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(hasNeg && hasPos);
}

export function generateIconPng(outputPath) {
  const size = 128;
  const raw = Buffer.alloc(size * (size * 4 + 1));

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // filter type 0

    for (let x = 0; x < size; x++) {
      const idx = rowStart + 1 + x * 4;
      const t = (x + y) / (2 * size);

      // Transparent outside rounded badge
      if (!insideRoundedRect(x, y, 4, 4, size - 5, size - 5, 24)) {
        raw[idx] = 0;
        raw[idx + 1] = 0;
        raw[idx + 2] = 0;
        raw[idx + 3] = 0;
        continue;
      }

      // Dark navy-to-slate gradient background
      let r = lerp(12, 22, t);
      let g = lerp(20, 38, t);
      let b = lerp(38, 66, t);

      // Subtle bright DGG blue border ring
      if (!insideRoundedRect(x, y, 10, 10, size - 11, size - 11, 19)) {
        r = lerp(29, 86, t);
        g = lerp(120, 180, t);
        b = lerp(242, 255, t);
      }

      // Center bigscreen frame (left video pane + right chat pane)
      const inOuterScreen = insideRoundedRect(x, y, 22, 30, 105, 97, 8);
      const inVideoPane = insideRoundedRect(x, y, 27, 35, 79, 92, 4);
      const inChatPane = insideRoundedRect(x, y, 83, 35, 100, 92, 4);

      if (inOuterScreen) {
        r = 35;
        g = 112;
        b = 224;
      }
      if (inVideoPane) {
        r = 15;
        g = 24;
        b = 44;
        // Crisp play triangle in the video pane
        if (insideTriangle(x, y, 46, 50, 46, 77, 67, 63.5)) {
          r = 235;
          g = 245;
          b = 255;
        }
      }
      if (inChatPane) {
        r = 20;
        g = 34;
        b = 58;
        // Chat line bars
        const isBar =
          (y >= 44 && y <= 48 && x >= 87 && x <= 96) ||
          (y >= 55 && y <= 59 && x >= 87 && x <= 94) ||
          (y >= 66 && y <= 70 && x >= 87 && x <= 96) ||
          (y >= 77 && y <= 81 && x >= 87 && x <= 93);
        if (isBar) {
          r = 96;
          g = 182;
          b = 255;
        }
      }

      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
      raw[idx + 3] = 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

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

if (import.meta.url === `file://${process.argv[1]}`) {
  const out = path.resolve(process.cwd(), "assets/icon.png");
  generateIconPng(out);
  console.log(`Generated icon at ${out}`);
}
