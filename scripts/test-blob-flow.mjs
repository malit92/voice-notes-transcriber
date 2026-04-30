// E2E test: upload to Blob, call /api/transcribe (whisper), then /api/clean.
import { put } from '@vercel/blob';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Load .env.local manually (no dotenv dep needed for one var).
const envPath = path.join(__dirname, '..', '.env.local');
for (const line of readFileSync(envPath, 'utf-8').split(/\r?\n/)) {
  const m = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
  if (m) process.env[m[1]] = m[2].replace(/^"(.*)"$/, '$1');
}

const filePath = process.argv[2] ?? path.join(__dirname, '../test-fake.mp3');
const apiBase = process.argv[3] ?? 'https://git-practice-mocha.vercel.app';

const buf = readFileSync(filePath);
console.log(`[1/3] Uploading ${path.basename(filePath)} (${buf.length} bytes)...`);

const t0 = Date.now();
const blob = await put(`test-${Date.now()}-${path.basename(filePath)}`, buf, {
  access: 'public',
  contentType: 'audio/mpeg',
});
console.log(`      Blob URL: ${blob.url}  (${Date.now() - t0}ms)`);

console.log(`\n[2/3] POST ${apiBase}/api/transcribe ...`);
const t1 = Date.now();
const tres = await fetch(`${apiBase}/api/transcribe`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    blobUrl: blob.url,
    filename: path.basename(filePath),
    language: 'en',
  }),
});
const tjson = await tres.json();
if (!tres.ok) {
  console.error('   FAILED:', tres.status, tjson);
  process.exit(1);
}
console.log(
  `      raw="${(tjson.raw ?? '').slice(0, 80)}..." durationSec=${tjson.durationSec}  (${Date.now() - t1}ms)`
);

console.log(`\n[3/3] POST ${apiBase}/api/clean ...`);
const t2 = Date.now();
const cres = await fetch(`${apiBase}/api/clean`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ raw: tjson.raw }),
});
const cjson = await cres.json();
if (!cres.ok) {
  console.error('   FAILED:', cres.status, cjson);
  process.exit(1);
}
console.log(`      tldr="${cjson.summary.tldr.slice(0, 100)}..."`);
console.log(`      bullets=${cjson.summary.bullets.length} actionItems=${cjson.actionItems.length}  (${Date.now() - t2}ms)`);

console.log(`\nTotal: ${Date.now() - t0}ms — OK`);
