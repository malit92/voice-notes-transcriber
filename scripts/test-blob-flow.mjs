// E2E test: upload a file to Vercel Blob, then call /api/transcribe.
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
console.log(`Uploading ${filePath} (${buf.length} bytes) to blob...`);

const blob = await put(`test-${Date.now()}-${path.basename(filePath)}`, buf, {
  access: 'public',
  contentType: 'audio/mpeg',
});
console.log('Blob URL:', blob.url);

console.log(`\nPOST ${apiBase}/api/transcribe ...`);
const t0 = Date.now();
const res = await fetch(`${apiBase}/api/transcribe`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    blobUrl: blob.url,
    filename: path.basename(filePath),
    language: 'en',
  }),
});

if (!res.ok) {
  console.error('HTTP', res.status);
  console.error(await res.text());
  process.exit(1);
}

const reader = res.body.getReader();
const decoder = new TextDecoder();
let buffer = '';
while (true) {
  const { done, value } = await reader.read();
  if (done) break;
  buffer += decoder.decode(value, { stream: true });
  let nl;
  while ((nl = buffer.indexOf('\n')) !== -1) {
    const line = buffer.slice(0, nl).trim();
    buffer = buffer.slice(nl + 1);
    if (line) console.log('  ', line.slice(0, 200));
  }
}
console.log(`\nTotal: ${Date.now() - t0}ms`);
