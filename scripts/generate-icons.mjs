// One-time icon generator: renders SVG → PNG variants for PWA + iOS.
// Run with: node scripts/generate-icons.mjs
import sharp from 'sharp';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

// Design: violet square (#4F46E5) with white microphone glyph.
// 1024×1024 canvas. For Android maskable, the visible glyph stays inside the
// inner ~80% safe zone — iOS will round corners automatically.
const ACCENT = '#4F46E5';

const svgIcon = ({ background, withBg }) => `
<svg width="1024" height="1024" viewBox="0 0 1024 1024" xmlns="http://www.w3.org/2000/svg">
  ${withBg ? `<rect width="1024" height="1024" fill="${background}"/>` : ''}
  <g fill="none" stroke="white" stroke-width="56" stroke-linecap="round" stroke-linejoin="round">
    <!-- mic body -->
    <rect x="416" y="288" width="192" height="288" rx="96" ry="96" fill="white" stroke="none"/>
    <!-- mic stand arc -->
    <path d="M 320 512 C 320 618, 405 704, 512 704 C 619 704, 704 618, 704 512" />
    <!-- vertical stem -->
    <line x1="512" y1="704" x2="512" y2="800"/>
    <!-- base -->
    <line x1="416" y1="800" x2="608" y2="800"/>
  </g>
</svg>
`;

const fullSvg = svgIcon({ background: ACCENT, withBg: true });
const transparentSvg = svgIcon({ withBg: false });

async function render(svg, size, outName) {
  const out = path.join(PUBLIC_DIR, outName);
  await sharp(Buffer.from(svg))
    .resize(size, size)
    .png({ compressionLevel: 9 })
    .toFile(out);
  console.log('  wrote', outName, `(${size}×${size})`);
}

async function main() {
  await mkdir(PUBLIC_DIR, { recursive: true });

  // SVG itself for modern browsers.
  await writeFile(path.join(PUBLIC_DIR, 'icon.svg'), fullSvg.trim());
  console.log('  wrote icon.svg');

  // PWA standard.
  await render(fullSvg, 192, 'icon-192.png');
  await render(fullSvg, 512, 'icon-512.png');

  // Android adaptive (maskable) — full bleed, mic stays in safe zone.
  await render(fullSvg, 512, 'icon-maskable-512.png');

  // iOS Home Screen — Apple expects 180×180, no transparency.
  await render(fullSvg, 180, 'apple-touch-icon.png');

  // Favicon (browser tab) — 32×32 PNG. SVG works in modern browsers but PNG
  // is safer for older Safari and bookmark previews.
  await render(fullSvg, 32, 'favicon-32.png');

  console.log('\nDone.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
