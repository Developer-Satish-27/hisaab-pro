import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

/**
 * Minimal pure-Node PNG generator using zlib.deflateSync so PWA icons
 * are real valid PNG files without needing native canvas packages.
 */
function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xedb88320 & mask);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([len, combined, crcBuf]);
}

function encodePng(width, height, pixelFn) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0; // filter type 0
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = pixelFn(x, y, width, height);
      const idx = y * stride + 1 + x * 4;
      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
      raw[idx + 3] = a;
    }
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * Draw a clean geometric ledger/rupee-inspired brand emblem (not any third-party logo).
 */
function renderIconPixel(x, y, size, maskable) {
  const nx = x / size;
  const ny = y / size;

  // Deep teal-emerald brand background (#0f5132 -> #14532d gradient)
  const bgR = Math.round(15 + ny * 6);
  const bgG = Math.round(81 - ny * 10);
  const bgB = Math.round(58 + nx * 12);

  // Rounded corner mask for non-maskable icons
  if (!maskable) {
    const r = 0.2;
    const dx = Math.max(r - nx, 0, nx - (1 - r));
    const dy = Math.max(r - ny, 0, ny - (1 - r));
    if (dx * dx + dy * dy > r * r) {
      return [0, 0, 0, 0];
    }
  }

  // Ledger/book card frame in center
  const pad = maskable ? 0.24 : 0.18;
  const inCard = nx >= pad && nx <= 1 - pad && ny >= pad && ny <= 1 - pad;
  if (inCard) {
    // Crisp white/cream ledger sheet
    const border = 0.035;
    const onBorder =
      nx < pad + border || nx > 1 - pad - border || ny < pad + border || ny > 1 - pad - border;

    if (onBorder) {
      return [248, 250, 252, 255];
    }

    // Gold accent header bar inside sheet
    if (ny >= pad + border && ny <= pad + border + 0.09) {
      return [217, 119, 6, 255];
    }

    // Two clean ledger balance lines (Dr / Cr columns)
    const lineY1 = pad + 0.24;
    const lineY2 = pad + 0.36;
    const lineY3 = pad + 0.48;
    const lineH = 0.04;
    const leftCol = nx >= pad + 0.09 && nx <= 0.47;
    const rightCol = nx >= 0.53 && nx <= 1 - pad - 0.09;

    const onLine =
      ((ny >= lineY1 && ny <= lineY1 + lineH) ||
        (ny >= lineY2 && ny <= lineY2 + lineH) ||
        (ny >= lineY3 && ny <= lineY3 + lineH)) &&
      (leftCol || rightCol);

    if (onLine) {
      return [241, 245, 249, 255];
    }

    // Vertical divider line
    if (nx >= 0.49 && nx <= 0.51 && ny >= pad + 0.16 && ny <= 1 - pad - 0.08) {
      return [148, 163, 184, 255];
    }
  }

  return [bgR, bgG, bgB, 255];
}

const outDir = path.resolve(process.cwd(), 'public/icons');
fs.mkdirSync(outDir, { recursive: true });

const targets = [
  { name: 'icon-192.png', size: 192, maskable: false },
  { name: 'icon-512.png', size: 512, maskable: false },
  { name: 'icon-maskable-512.png', size: 512, maskable: true },
  { name: 'apple-touch-icon.png', size: 180, maskable: false },
];

for (const t of targets) {
  const png = encodePng(t.size, t.size, (x, y, w) => renderIconPixel(x, y, w, t.maskable));
  fs.writeFileSync(path.join(outDir, t.name), png);
  console.log(`Generated ${t.name} (${png.length} bytes)`);
}
