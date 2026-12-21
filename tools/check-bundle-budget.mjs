import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const DIST_DIR = path.join(process.cwd(), 'dist');
const INDEX_HTML = path.join(DIST_DIR, 'index.html');
const ASSETS_DIR = path.join(DIST_DIR, 'assets');

// Budget limits (raw & gzip) protecting first-paint on low-end Android phones
const BUDGETS = {
  entryJsGzipMaxBytes: 252 * 1024, // <= 252 KiB gzipped initial boot JS (all vendor + app + i18n + SW update)
  appMainChunkRawMaxBytes: 510 * 1024, // <= 510 KiB raw main app JS chunk
  cssRawMaxBytes: 115 * 1024, // <= 115 KiB raw CSS (Tailwind v4 + shadcn + Aasaan Mode + local Noto/Kalam)
};

if (!fs.existsSync(INDEX_HTML)) {
  console.error('Missing dist/index.html. Run `npm run build` first.');
  process.exit(1);
}

const html = fs.readFileSync(INDEX_HTML, 'utf8');
const scriptMatches = [...html.matchAll(/src="(?:[^"]*)\/assets\/([^"]+\.js)"/g)].map((m) => m[1]);
const preloadMatches = [...html.matchAll(/href="(?:[^"]*)\/assets\/([^"]+\.js)"/g)].map(
  (m) => m[1]
);
const bootJsFiles = [...new Set([...scriptMatches, ...preloadMatches])];

let totalBootGzip = 0;
let mainChunkRaw = 0;

for (const fileName of bootJsFiles) {
  const fullPath = path.join(ASSETS_DIR, fileName);
  const buf = fs.readFileSync(fullPath);
  const gz = zlib.gzipSync(buf);
  totalBootGzip += gz.length;
  if (fileName.startsWith('index-')) {
    mainChunkRaw = buf.length;
  }
  console.log(
    `[boot js] ${fileName}: ${(buf.length / 1024).toFixed(1)} kB (gzip ${(gz.length / 1024).toFixed(1)} kB)`
  );
}

const cssFiles = fs.readdirSync(ASSETS_DIR).filter((name) => name.endsWith('.css'));
let totalCssRaw = 0;
for (const cssFile of cssFiles) {
  const buf = fs.readFileSync(path.join(ASSETS_DIR, cssFile));
  totalCssRaw += buf.length;
  console.log(`[css] ${cssFile}: ${(buf.length / 1024).toFixed(1)} kB`);
}

console.log(
  `Boot JS gzipped total: ${(totalBootGzip / 1024).toFixed(1)} kB / limit ${(BUDGETS.entryJsGzipMaxBytes / 1024).toFixed(0)} kB`
);
console.log(
  `Main entry raw: ${(mainChunkRaw / 1024).toFixed(1)} kB / limit ${(BUDGETS.appMainChunkRawMaxBytes / 1024).toFixed(0)} kB`
);

const failures = [];
for (const fileName of bootJsFiles) {
  if (fileName.includes('exceljs') || fileName.includes('xlsx')) {
    failures.push(`Heavy library "${fileName}" must remain lazy-loaded, not in initial boot!`);
  }
}
if (totalBootGzip > BUDGETS.entryJsGzipMaxBytes) {
  failures.push(`Boot JS gzip ${(totalBootGzip / 1024).toFixed(1)} kB exceeds budget`);
}
if (mainChunkRaw > BUDGETS.appMainChunkRawMaxBytes) {
  failures.push(`Main entry raw ${(mainChunkRaw / 1024).toFixed(1)} kB exceeds budget`);
}
if (totalCssRaw > BUDGETS.cssRawMaxBytes) {
  failures.push(`CSS raw ${(totalCssRaw / 1024).toFixed(1)} kB exceeds budget`);
}

if (failures.length > 0) {
  console.error('Bundle budget check FAILED:\n - ' + failures.join('\n - '));
  process.exit(1);
}

console.log('Bundle budget check PASSED.');
