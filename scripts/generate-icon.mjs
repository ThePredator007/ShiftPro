import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

const SIZE = 512;
const raw = Buffer.alloc((SIZE * 4 + 1) * SIZE);

function setPixel(x, y, r, g, b, a = 255) {
  if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return;
  const idx = y * (SIZE * 4 + 1) + 1 + x * 4;
  raw[idx] = r;
  raw[idx + 1] = g;
  raw[idx + 2] = b;
  raw[idx + 3] = a;
}

function insideRoundedRect(x, y, rx, ry, rw, rh, radius) {
  if (x < rx || x >= rx + rw || y < ry || y >= ry + rh) return false;
  const cx = Math.max(rx + radius, Math.min(x, rx + rw - radius - 1));
  const cy = Math.max(ry + radius, Math.min(y, ry + rh - radius - 1));
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= radius * radius;
}

// Draw modern ShiftPro icon: deep slate rounded square + indigo header + clean shift bars
for (let y = 0; y < SIZE; y++) {
  raw[y * (SIZE * 4 + 1)] = 0; // filter type 0
  for (let x = 0; x < SIZE; x++) {
    if (!insideRoundedRect(x, y, 20, 20, 472, 472, 108)) {
      setPixel(x, y, 0, 0, 0, 0);
      continue;
    }

    // Outer subtle indigo-slate border
    const isBorder = !insideRoundedRect(x, y, 30, 30, 452, 452, 98);
    if (isBorder) {
      setPixel(x, y, 67, 78, 128, 255);
      continue;
    }

    // Background dark charcoal surface (#161A23)
    setPixel(x, y, 22, 26, 35, 255);

    // Calendar / Rota header bar (#6366F1 indigo)
    if (insideRoundedRect(x, y, 88, 96, 336, 76, 22)) {
      setPixel(x, y, 99, 102, 241, 255);
    }

    // Two calendar rings on top
    if (
      insideRoundedRect(x, y, 152, 72, 28, 56, 14) ||
      insideRoundedRect(x, y, 332, 72, 28, 56, 14)
    ) {
      setPixel(x, y, 224, 231, 255, 255);
    }

    // Shift bars (3 clean horizontal Gantt blocks: Indigo, Sky, Emerald)
    if (insideRoundedRect(x, y, 96, 212, 210, 46, 14)) {
      setPixel(x, y, 129, 140, 248, 255); // Indigo
    }
    if (insideRoundedRect(x, y, 196, 284, 220, 46, 14)) {
      setPixel(x, y, 56, 189, 248, 255); // Sky
    }
    if (insideRoundedRect(x, y, 118, 356, 240, 46, 14)) {
      setPixel(x, y, 52, 211, 153, 255); // Emerald
    }
  }
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0);
ihdr.writeUInt32BE(SIZE, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // RGBA
ihdr[10] = 0;
ihdr[11] = 0;
ihdr[12] = 0;

const idat = zlib.deflateSync(raw, { level: 9 });
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk('IHDR', ihdr),
  chunk('IDAT', idat),
  chunk('IEND', Buffer.alloc(0)),
]);

const outDir = path.resolve('build');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'icon.png'), png);
console.log('Generated build/icon.png (512x512)');
