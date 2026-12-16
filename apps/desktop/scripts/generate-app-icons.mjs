import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const outDir = path.resolve(import.meta.dirname, '..', 'resources');
fs.mkdirSync(outDir, { recursive: true });

// Precompute CRC32 table for PNG chunks.
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type: RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter type None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  const idat = zlib.deflateSync(raw, { level: 9 });

  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function encodeIco(entries) {
  const count = entries.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: ICO
  header.writeUInt16LE(count, 4);

  const dirSize = count * 16;
  const dir = Buffer.alloc(dirSize);
  let offset = 6 + dirSize;

  for (let i = 0; i < count; i++) {
    const { size, png } = entries[i];
    const base = i * 16;
    dir[base] = size >= 256 ? 0 : size;
    dir[base + 1] = size >= 256 ? 0 : size;
    dir[base + 2] = 0; // color palette
    dir[base + 3] = 0; // reserved
    dir.writeUInt16LE(1, base + 4); // planes
    dir.writeUInt16LE(32, base + 6); // bpp
    dir.writeUInt32LE(png.length, base + 8);
    dir.writeUInt32LE(offset, base + 12);
    offset += png.length;
  }

  return Buffer.concat([header, dir, ...entries.map((e) => e.png)]);
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function sdRoundedBox(px, py, bx, by, r) {
  const qx = Math.abs(px) - bx + r;
  const qy = Math.abs(py) - by + r;
  return (
    Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) +
    Math.min(Math.max(qx, qy), 0) -
    r
  );
}

function sdCircle(px, py, cx, cy, r) {
  return Math.hypot(px - cx, py - cy) - r;
}

// Signed distance to the white puzzle-piece glyph in normalized [-1, 1] space.
function sdPuzzle(nx, ny) {
  const cx = -0.05;
  const cy = 0.05;
  const half = 0.30;
  const corner = 0.075;

  const body = sdRoundedBox(nx - cx, ny - cy, half, half, corner);
  const topTab = sdCircle(nx, ny, cx, cy - 0.34, 0.145);
  const rightTab = sdCircle(nx, ny, cx + 0.34, cy, 0.145);
  const leftCut = sdCircle(nx, ny, cx - 0.30, cy, 0.13);
  const bottomCut = sdCircle(nx, ny, cx, cy + 0.30, 0.13);

  const withTabs = Math.min(body, topTab, rightTab);
  return Math.max(withTabs, -leftCut, -bottomCut);
}

function renderIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const invHalf = 2 / size;
  const aaWidth = invHalf * 0.9;

  // App accent palette (#5865f2) with subtle vertical gradient.
  const topColor = [104, 117, 245];
  const bottomColor = [72, 84, 224];
  const fgColor = [255, 255, 255];

  const samples = size <= 64 ? 3 : 2;
  const invSamples = 1 / samples;
  const sampleWeight = 1 / (samples * samples);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let accR = 0;
      let accG = 0;
      let accB = 0;
      let accA = 0;

      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const px = x + (sx + 0.5) * invSamples;
          const py = y + (sy + 0.5) * invSamples;
          const nx = px * invHalf - 1;
          const ny = py * invHalf - 1;

          const bgDist = sdRoundedBox(nx, ny, 0.88, 0.88, 0.28);
          const bgAlpha = clamp01(0.5 - bgDist / aaWidth);
          if (bgAlpha <= 0) continue;

          const gradT = clamp01((ny + 0.88) / 1.76);
          const bgR = topColor[0] + (bottomColor[0] - topColor[0]) * gradT;
          const bgG = topColor[1] + (bottomColor[1] - topColor[1]) * gradT;
          const bgB = topColor[2] + (bottomColor[2] - topColor[2]) * gradT;

          const glyphDist = sdPuzzle(nx, ny);
          const glyphAlpha = clamp01(0.5 - glyphDist / aaWidth);

          const r = bgR * (1 - glyphAlpha) + fgColor[0] * glyphAlpha;
          const g = bgG * (1 - glyphAlpha) + fgColor[1] * glyphAlpha;
          const b = bgB * (1 - glyphAlpha) + fgColor[2] * glyphAlpha;

          accR += r * bgAlpha * sampleWeight;
          accG += g * bgAlpha * sampleWeight;
          accB += b * bgAlpha * sampleWeight;
          accA += bgAlpha * sampleWeight;
        }
      }

      if (accA > 0) {
        const idx = (y * size + x) * 4;
        rgba[idx] = Math.round(accR / accA);
        rgba[idx + 1] = Math.round(accG / accA);
        rgba[idx + 2] = Math.round(accB / accA);
        rgba[idx + 3] = Math.round(accA * 255);
      }
    }
  }

  return encodePng(size, size, rgba);
}

const icoSizes = [16, 24, 32, 48, 64, 128, 256];
const icoEntries = icoSizes.map((size) => ({
  size,
  png: renderIcon(size),
}));

const icoPath = path.join(outDir, 'icon.ico');
fs.writeFileSync(icoPath, encodeIco(icoEntries));

const pngPath = path.join(outDir, 'icon.png');
fs.writeFileSync(pngPath, renderIcon(512));

console.log(`Generated app icons: ${icoPath}, ${pngPath}`);
