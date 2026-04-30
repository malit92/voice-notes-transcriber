# Voice Notes Transcriber

Personal AI transcription web app. Drop a voice memo, get a clean structured transcript with summary and action items.

Built with Next.js 15, React 19, TypeScript, Tailwind v4, and the OpenAI API.

## Features

- Drag, drop, paste, or click — upload `.m4a`, `.mp3`, `.wav`, or `.webm`
- Streaming pipeline: real-time stage indicator (uploading → transcribing → enhancing)
- OpenAI Whisper for transcription
- GPT-4 for clean-up, summary, and action item extraction
- Per-section copy buttons + download as `.txt` or `.md`
- Light + dark mode (system-aware)
- Mobile-first responsive
- API key stays server-side only

## Setup

### 1. Install dependencies

```bash
npm install
```

(or `pnpm install` / `yarn`)

### 2. Add your OpenAI API key

```bash
cp .env.example .env.local
```

Open `.env.local` and set:

```
OPENAI_API_KEY=sk-proj-...
```

Get a key at https://platform.openai.com/api-keys.

### 3. Run locally

```bash
npm run dev
```

Open http://localhost:3000.

### 4. Upload audio

1. Click the drop zone (or drag a file from anywhere on the page).
2. Confirm the file in the preview card → click **Transcribe**.
3. Watch the pipeline: uploading → transcribing → enhancing.
4. Read your TL;DR, action items, and clean transcript.
5. Copy any section, or download `.txt` / `.md`.

### 5. Deploy to Vercel

```bash
npx vercel
```

Then in **Project Settings → Environment Variables** add:

| Name | Value |
| --- | --- |
| `OPENAI_API_KEY` | your key |
| `OPENAI_TRANSCRIBE_MODEL` | `whisper-1` *(optional)* |
| `OPENAI_ENHANCE_MODEL` | `gpt-4o` *(optional)* |

#### Vercel plan limits — important

| | Hobby | Pro |
| --- | --- | --- |
| Request body size | **4.5 MB** | 100 MB |
| Function `maxDuration` | 60 s | 60 s default, **800 s** with Fluid Compute |

The 25 MB file limit assumes the **Pro** plan. On **Hobby**, files larger than ~4 MB will fail before reaching the API route. Either:

- Stay under 4 MB (compress with `ffmpeg -i in.m4a -b:a 32k out.m4a`), **or**
- Upgrade to Pro and enable **Fluid Compute** in Project Settings → Functions for files near the 25 MB cap.

`vercel.json` pins `maxDuration: 60` and region `iad1` (close to OpenAI).

## How it works

```
Browser ──audio──► /api/transcribe ──► OpenAI Whisper ──► raw text
                         │
                         └──► OpenAI GPT-4 (JSON mode) ──► clean + summary + actions
                         │
                         └◄── streaming NDJSON ◄── stage events
```

The browser never sees your `OPENAI_API_KEY`. All API calls happen in the Next.js Route Handler.

## Privacy

- No database. The server does not persist audio or transcripts.
- No analytics, no cookies, no tracking.
- The audio file is forwarded to OpenAI as part of the API call only.
- Action item checkbox state is stored in your browser session only.

## Limits

- File size: **25 MB** (OpenAI Whisper hard cap; Vercel Hobby plan caps body at 4.5 MB — see Deploy section)
- Supported formats: `.m4a`, `.mp3`, `.wav`, `.webm`
- Rate limit: 10 requests / minute per IP (in-memory, per-instance — see `lib/rate-limit.ts`)
- Function timeout: 60 s. Long audio (>10 min) needs Pro plan + Fluid Compute.

## Project structure

```
app/
  layout.tsx             root layout, fonts, theme bootstrap
  page.tsx               main app — single-page state machine
  globals.css            Tailwind v4 + design tokens
  api/transcribe/route.ts  POST endpoint, NDJSON streaming
components/              UI components
hooks/                   custom React hooks
lib/                     env, validation, rate-limit, format, download
types/                   shared TypeScript types
```

## Scripts

- `npm run dev` — local development
- `npm run build` — production build
- `npm run start` — start production server
- `npm run typecheck` — TypeScript only
- `npm run lint` — ESLint
