import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const outDir = path.resolve(import.meta.dirname, '..', 'resources', 'tray');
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

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function renderCircle(size, fill, border) {
  const rgba = Buffer.alloc(size * size * 4);
  const center = (size - 1) / 2;
  const outerRadius = size * 0.42;
  const borderWidth = Math.max(1, size * 0.08);
  const innerRadius = outerRadius - borderWidth;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - center;
      const dy = y - center;
      const dist = Math.hypot(dx, dy);

      // Smooth 1px anti-aliasing along outer and inner edges
      const outerAlpha = clamp01(outerRadius + 0.5 - dist);
      if (outerAlpha <= 0) continue;

      const innerMix = clamp01(innerRadius + 0.5 - dist);
      const r = Math.round(fill[0] * innerMix + border[0] * (1 - innerMix));
      const g = Math.round(fill[1] * innerMix + border[1] * (1 - innerMix));
      const b = Math.round(fill[2] * innerMix + border[2] * (1 - innerMix));
      const a = Math.round(outerAlpha * 255);

      const idx = (y * size + x) * 4;
      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = a;
    }
  }

  return encodePng(size, size, rgba);
}

const states = {
  stopped: { fill: [140, 149, 159], border: [87, 96, 106] },
  connecting: { fill: [245, 184, 46], border: [184, 130, 8] },
  online: { fill: [46, 160, 67], border: [27, 110, 45] },
  error: { fill: [229, 72, 77], border: [158, 32, 37] },
};

for (const [name, colors] of Object.entries(states)) {
  fs.writeFileSync(path.join(outDir, `${name}.png`), renderCircle(16, colors.fill, colors.border));
  fs.writeFileSync(path.join(outDir, `${name}@2x.png`), renderCircle(32, colors.fill, colors.border));
}

console.log(`Generated tray icons in ${outDir}`);
