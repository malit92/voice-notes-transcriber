import type { NextRequest } from 'next/server';
import OpenAI, { toFile } from 'openai';
import { del } from '@vercel/blob';
import { z } from 'zod';
import { env } from '@/lib/env';
import { rateLimit } from '@/lib/rate-limit';
import { MAX_BYTES, ACCEPTED_EXTENSIONS } from '@/lib/validation';
import { cleanupTranscript } from '@/lib/cleanup';
import {
  transcodeToMp3,
  FfmpegMissingError,
  FfmpegTranscodeError,
} from '@/lib/transcode';
import type { TranscriptionResult } from '@/types';

export const runtime = 'nodejs';
// 60s = Vercel Hobby/Node default. For longer audio enable Fluid Compute on Pro and raise this.
export const maxDuration = 60;
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const ip =
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    req.headers.get('x-real-ip') ??
    'local';

  if (!rateLimit(ip)) {
    return jsonError('RATE_LIMIT', 'Too many requests. Please wait a minute.', 429);
  }

  const ALLOWED_LANGS = [
    'auto',
    'ru',
    'en',
    'ar',
    'es',
    'fr',
    'de',
    'pt',
    'it',
    'tr',
    'uk',
    'pl',
    'zh',
    'ja',
  ] as const;

  const requestSchema = z.object({
    blobUrl: z.string().url(),
    filename: z.string().min(1).max(300),
    language: z.enum(ALLOWED_LANGS).optional(),
  });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError('INVALID_FORMAT', 'Could not parse the request body.', 400);
  }

  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('INVALID_FORMAT', 'Invalid request payload.', 400);
  }

  const { blobUrl, filename } = parsed.data;
  const languageInput = parsed.data.language ?? 'auto';
  const language = languageInput === 'auto' ? undefined : languageInput;

  // Validate filename extension client-side check (defence in depth — the
  // /api/blob-upload route also enforces it before the upload is allowed).
  const lowerName = filename.toLowerCase();
  const hasValidExt = ACCEPTED_EXTENSIONS.some((ext) =>
    lowerName.endsWith(ext)
  );
  if (!hasValidExt) {
    return jsonError(
      'INVALID_FORMAT',
      `Unsupported format. Use ${ACCEPTED_EXTENSIONS.join(', ')}.`,
      400
    );
  }

  // Refuse to fetch arbitrary URLs — only the project's own blob host.
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(blobUrl);
  } catch {
    return jsonError('INVALID_FORMAT', 'Invalid blob URL.', 400);
  }
  if (!parsedUrl.hostname.endsWith('.public.blob.vercel-storage.com') &&
      !parsedUrl.hostname.endsWith('.private.blob.vercel-storage.com')) {
    return jsonError('INVALID_FORMAT', 'Blob URL is not on Vercel Blob.', 400);
  }

  let openai: OpenAI;
  let resolvedEnv: ReturnType<typeof env>;
  try {
    resolvedEnv = env();
    openai = new OpenAI({
      apiKey: resolvedEnv.OPENAI_API_KEY,
      maxRetries: 0,
      timeout: 240_000,
    });
  } catch (err) {
    console.error('[transcribe] env error:', err instanceof Error ? err.message : err);
    return jsonError('API_ERROR', 'Server is not configured. Contact the administrator.', 500);
  }

  const isTransientNetworkError = (err: unknown): boolean => {
    if (!(err instanceof Error)) return false;
    const cause = (err as { cause?: { code?: string } }).cause;
    const code = cause?.code;
    if (
      code === 'ECONNRESET' ||
      code === 'ETIMEDOUT' ||
      code === 'EPIPE' ||
      code === 'UND_ERR_SOCKET' ||
      code === 'ECONNABORTED'
    ) {
      return true;
    }
    if (err instanceof OpenAI.APIConnectionTimeoutError) return true;
    if (err instanceof OpenAI.APIConnectionError) return true;
    const msg = err.message || '';
    return /Connection error|socket hang up|fetch failed|Request timed out|timeout/i.test(
      msg
    );
  };

  const sleep = (ms: number) =>
    new Promise<void>((resolve) => setTimeout(resolve, ms));

  // Detect actual audio container from magic bytes. Whisper picks its parser
  // based on filename extension, so a file named `.mp3` whose content is
  // actually an MP4/M4A container fails. We rename based on real content.
  const detectExtensionByMagic = (peek: Buffer): string | null => {
    if (peek.length < 12) return null;
    // ID3v2 tag → mp3
    if (peek[0] === 0x49 && peek[1] === 0x44 && peek[2] === 0x33) return '.mp3';
    // MPEG audio frame sync (FF Ex / FF Fx) → mp3
    if (peek[0] === 0xff && (peek[1] & 0xe0) === 0xe0) return '.mp3';
    // ISO BMFF / MP4 / M4A / MOV — `ftyp` at offset 4..7
    if (
      peek[4] === 0x66 &&
      peek[5] === 0x74 &&
      peek[6] === 0x79 &&
      peek[7] === 0x70
    ) {
      return '.m4a';
    }
    // RIFF....WAVE
    if (
      peek[0] === 0x52 &&
      peek[1] === 0x49 &&
      peek[2] === 0x46 &&
      peek[3] === 0x46 &&
      peek[8] === 0x57 &&
      peek[9] === 0x41 &&
      peek[10] === 0x56 &&
      peek[11] === 0x45
    ) {
      return '.wav';
    }
    // OggS
    if (
      peek[0] === 0x4f &&
      peek[1] === 0x67 &&
      peek[2] === 0x67 &&
      peek[3] === 0x53
    ) {
      return '.ogg';
    }
    // fLaC
    if (
      peek[0] === 0x66 &&
      peek[1] === 0x4c &&
      peek[2] === 0x61 &&
      peek[3] === 0x43
    ) {
      return '.flac';
    }
    // EBML (Matroska/WebM)
    if (
      peek[0] === 0x1a &&
      peek[1] === 0x45 &&
      peek[2] === 0xdf &&
      peek[3] === 0xa3
    ) {
      return '.webm';
    }
    return null;
  };

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: Record<string, unknown>) => {
        try {
          controller.enqueue(encoder.encode(JSON.stringify(event) + '\n'));
        } catch {
          // controller may be closed if client aborted; safe to swallow
        }
      };

      const fail = (code: string, message: string) => {
        send({ stage: 'error', error: { code, message } });
        try {
          controller.close();
        } catch {
          // already closed
        }
      };

      // Cancel upstream calls if the client disconnects.
      const onAbort = () => {
        try {
          controller.close();
        } catch {
          // ignore
        }
      };
      req.signal.addEventListener('abort', onAbort, { once: true });

      try {
        send({ stage: 'transcribing' });

        // Pull the file out of Vercel Blob. The 4.5 MB function body limit
        // doesn't apply because the original upload went directly to Blob;
        // /api/transcribe only ever sees a tiny JSON payload.
        const blobRes = await fetch(blobUrl, { signal: req.signal });
        if (!blobRes.ok) {
          return fail(
            'API_ERROR',
            `Could not retrieve uploaded file from storage (${blobRes.status}).`
          );
        }
        const inputBuffer = Buffer.from(await blobRes.arrayBuffer());
        const blobContentType =
          blobRes.headers.get('content-type') ?? 'application/octet-stream';

        if (inputBuffer.length > MAX_BYTES) {
          return fail(
            'FILE_TOO_LARGE',
            `File is larger than ${Math.round(MAX_BYTES / 1024 / 1024)} MB.`
          );
        }

        // Whisper picks its parser by filename extension. The user's filename
        // might have wrong case or even wrong extension (e.g. a QuickTime
        // file renamed to .mp3). Detect the real format from magic bytes
        // first; fall back to the original (lowercased) extension.
        const peekBuf = inputBuffer.subarray(0, 32);
        const detectedExt = detectExtensionByMagic(peekBuf);
        const lastDot = filename.lastIndexOf('.');
        const originalExt =
          lastDot === -1 ? '' : filename.slice(lastDot).toLowerCase();

        // Brands inside ftyp boxes that Whisper accepts as `.m4a`/`.mp4`.
        // QuickTime (`qt  `) is not in this list and must be transcoded.
        const WHISPER_FTYP_BRANDS = new Set([
          'M4A ',
          'M4B ',
          'M4V ',
          'mp41',
          'mp42',
          'isom',
          'iso2',
          'iso4',
          'iso5',
          'iso6',
          'avc1',
          'dash',
          'f4v ',
        ]);
        const isFtyp =
          peekBuf[4] === 0x66 &&
          peekBuf[5] === 0x74 &&
          peekBuf[6] === 0x79 &&
          peekBuf[7] === 0x70;
        const ftypBrand = isFtyp
          ? peekBuf.slice(8, 12).toString('latin1')
          : null;
        const isUnsupportedFtyp =
          isFtyp && ftypBrand !== null && !WHISPER_FTYP_BRANDS.has(ftypBrand);

        // Decide whether to transcode. Convert if format is genuinely
        // unsupported (e.g. QuickTime brand `qt  `) or unrecognized entirely.
        const needsTranscode =
          isUnsupportedFtyp || (detectedExt === null && originalExt === '');

        let fileForApi;
        if (needsTranscode) {
          console.log(
            '[transcribe] transcoding to mp3: file=%s brand=%s',
            filename,
            ftypBrand ?? '(none)'
          );
          const mp3Buf = await transcodeToMp3(inputBuffer, req.signal);
          fileForApi = await toFile(mp3Buf, 'audio.mp3', {
            type: 'audio/mpeg',
          });
        } else {
          const ext = detectedExt ?? (originalExt || '.mp3');
          const contentTypeByExt: Record<string, string> = {
            '.mp3': 'audio/mpeg',
            '.m4a': 'audio/mp4',
            '.wav': 'audio/wav',
            '.ogg': 'audio/ogg',
            '.flac': 'audio/flac',
            '.webm': 'audio/webm',
          };
          const contentType = contentTypeByExt[ext] ?? blobContentType;
          fileForApi = await toFile(inputBuffer, `audio${ext}`, {
            type: contentType,
          });
        }

        const MAX_ATTEMPTS = 3;
        let transcription: Awaited<
          ReturnType<typeof openai.audio.transcriptions.create>
        > | null = null;

        for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
          try {
            transcription = await openai.audio.transcriptions.create(
              {
                file: fileForApi,
                model: resolvedEnv.OPENAI_TRANSCRIBE_MODEL,
                response_format: 'verbose_json',
                temperature: 0,
                ...(language ? { language } : {}),
              },
              { signal: req.signal }
            );
            break;
          } catch (err) {
            if (req.signal.aborted) throw err;
            if (attempt < MAX_ATTEMPTS && isTransientNetworkError(err)) {
              const backoffMs = 1500 * Math.pow(2, attempt - 1);
              console.warn(
                `[transcribe] transient network error on attempt ${attempt}, retrying in ${backoffMs}ms`
              );
              await sleep(backoffMs);
              continue;
            }
            throw err;
          }
        }

        if (req.signal.aborted || !transcription) {
          controller.close();
          return;
        }

        const raw = (transcription.text ?? '').trim();
        const duration =
          (transcription as { duration?: number }).duration ?? 0;

        if (!raw) {
          return fail(
            'EMPTY_TRANSCRIPT',
            'No speech detected in the audio. Try a different file.'
          );
        }

        send({ stage: 'cleaning' });

        let cleaned;
        try {
          cleaned = await cleanupTranscript(
            openai,
            resolvedEnv.OPENAI_ENHANCE_MODEL,
            raw,
            req.signal
          );
        } catch (cleanupErr) {
          if (req.signal.aborted) {
            controller.close();
            return;
          }
          throw cleanupErr;
        }

        const result: TranscriptionResult = {
          filename,
          durationSec: duration,
          raw,
          cleanTranscript: cleaned.cleanTranscript,
          summary: cleaned.summary,
          actionItems: cleaned.actionItems.map((it, i) => ({
            id: `ai-${i}`,
            text: it.text,
          })),
        };

        send({ stage: 'completed', result });
        try {
          controller.close();
        } catch {
          // ignore
        }
      } catch (err) {
        // Client aborted — silently close, no error event needed.
        if (err instanceof Error && err.name === 'AbortError') {
          try {
            controller.close();
          } catch {
            // ignore
          }
          return;
        }

        // Log details internally; surface a sanitized message.
        console.error(
          '[transcribe]',
          err instanceof Error ? err.message : err
        );

        if (err instanceof FfmpegMissingError) {
          return fail(
            'API_ERROR',
            'Audio conversion tool (ffmpeg) is not installed on the server. Run `winget install Gyan.FFmpeg` and restart the dev server.'
          );
        }
        if (err instanceof FfmpegTranscodeError) {
          return fail(
            'INVALID_FORMAT',
            'Could not decode this audio file. The file may be corrupted or use an unsupported codec.'
          );
        }

        if (err instanceof OpenAI.APIError) {
          if (err.status === 429) {
            return fail('RATE_LIMIT', 'Upstream rate limit hit. Wait a moment and retry.');
          }
          if (err.status && err.status >= 400 && err.status < 500) {
            const msg = err.message || '';
            if (/Invalid file format/i.test(msg)) {
              return fail(
                'INVALID_FORMAT',
                'OpenAI Whisper does not support this file format (likely a QuickTime/MOV container). Please convert the file to .mp3 or .m4a (e.g. with VLC, Audacity, or an online converter) and upload again.'
              );
            }
            return fail('API_ERROR', 'The audio could not be processed.');
          }
          return fail('API_ERROR', 'Upstream error. Please try again.');
        }

        fail('API_ERROR', 'Failed to process audio. Please try again.');
      } finally {
        req.signal.removeEventListener('abort', onAbort);
        // Best-effort: delete the uploaded blob now that we're done with
        // it. If it fails (e.g. token expired), leave it — Vercel storage
        // is cheap and stale uploads can be cleaned up later.
        del(blobUrl).catch(() => {
          // ignore
        });
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

function jsonError(code: string, message: string, status: number): Response {
  return new Response(JSON.stringify({ ok: false, error: { code, message } }), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}
