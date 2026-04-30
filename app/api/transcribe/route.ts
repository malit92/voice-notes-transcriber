import type { NextRequest } from 'next/server';
import OpenAI, { toFile } from 'openai';
import { del } from '@vercel/blob';
import { z } from 'zod';
import { env } from '@/lib/env';
import { rateLimit } from '@/lib/rate-limit';
import { MAX_BYTES, ACCEPTED_EXTENSIONS } from '@/lib/validation';
import {
  transcodeToMp3,
  FfmpegMissingError,
  FfmpegTranscodeError,
} from '@/lib/transcode';

export const runtime = 'nodejs';
// 60s = Vercel Hobby cap. Whisper alone fits comfortably for files up to a
// few minutes; cleanup is split into /api/clean so each call has its own
// 60s budget.
export const maxDuration = 60;
export const dynamic = 'force-dynamic';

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
  if (peek[0] === 0x49 && peek[1] === 0x44 && peek[2] === 0x33) return '.mp3';
  if (peek[0] === 0xff && (peek[1] & 0xe0) === 0xe0) return '.mp3';
  if (
    peek[4] === 0x66 &&
    peek[5] === 0x74 &&
    peek[6] === 0x79 &&
    peek[7] === 0x70
  ) {
    return '.m4a';
  }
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
  if (
    peek[0] === 0x4f &&
    peek[1] === 0x67 &&
    peek[2] === 0x67 &&
    peek[3] === 0x53
  ) {
    return '.ogg';
  }
  if (
    peek[0] === 0x66 &&
    peek[1] === 0x4c &&
    peek[2] === 0x61 &&
    peek[3] === 0x43
  ) {
    return '.flac';
  }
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

export async function POST(req: NextRequest) {
  const ip =
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    req.headers.get('x-real-ip') ??
    'local';

  if (!rateLimit(ip)) {
    return jsonError('RATE_LIMIT', 'Too many requests. Please wait a minute.', 429);
  }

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

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(blobUrl);
  } catch {
    return jsonError('INVALID_FORMAT', 'Invalid blob URL.', 400);
  }
  if (
    !parsedUrl.hostname.endsWith('.public.blob.vercel-storage.com') &&
    !parsedUrl.hostname.endsWith('.private.blob.vercel-storage.com')
  ) {
    return jsonError('INVALID_FORMAT', 'Blob URL is not on Vercel Blob.', 400);
  }

  let openai: OpenAI;
  let resolvedEnv: ReturnType<typeof env>;
  try {
    resolvedEnv = env();
    openai = new OpenAI({
      apiKey: resolvedEnv.OPENAI_API_KEY,
      maxRetries: 0,
      timeout: 55_000, // a hair under our maxDuration so we never hang past it
    });
  } catch (err) {
    console.error('[transcribe] env error:', err instanceof Error ? err.message : err);
    return jsonError(
      'API_ERROR',
      'Server is not configured. Contact the administrator.',
      500
    );
  }

  try {
    // Pull the file out of Vercel Blob.
    const blobRes = await fetch(blobUrl, { signal: req.signal });
    if (!blobRes.ok) {
      return jsonError(
        'API_ERROR',
        `Could not retrieve uploaded file from storage (${blobRes.status}).`,
        502
      );
    }
    const inputBuffer = Buffer.from(await blobRes.arrayBuffer());
    const blobContentType =
      blobRes.headers.get('content-type') ?? 'application/octet-stream';

    if (inputBuffer.length > MAX_BYTES) {
      return jsonError(
        'FILE_TOO_LARGE',
        `File is larger than ${Math.round(MAX_BYTES / 1024 / 1024)} MB.`,
        413
      );
    }

    const peekBuf = inputBuffer.subarray(0, 32);
    const detectedExt = detectExtensionByMagic(peekBuf);
    const lastDot = filename.lastIndexOf('.');
    const originalExt =
      lastDot === -1 ? '' : filename.slice(lastDot).toLowerCase();

    const isFtyp =
      peekBuf[4] === 0x66 &&
      peekBuf[5] === 0x74 &&
      peekBuf[6] === 0x79 &&
      peekBuf[7] === 0x70;
    const ftypBrand = isFtyp ? peekBuf.slice(8, 12).toString('latin1') : null;
    const isUnsupportedFtyp =
      isFtyp && ftypBrand !== null && !WHISPER_FTYP_BRANDS.has(ftypBrand);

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
      fileForApi = await toFile(mp3Buf, 'audio.mp3', { type: 'audio/mpeg' });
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
      return jsonError('UNKNOWN', 'Cancelled.', 499);
    }

    const raw = (transcription.text ?? '').trim();
    const durationSec =
      (transcription as { duration?: number }).duration ?? 0;

    if (!raw) {
      return jsonError(
        'EMPTY_TRANSCRIPT',
        'No speech detected in the audio. Try a different file.',
        400
      );
    }

    return new Response(JSON.stringify({ raw, durationSec, filename }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return new Response(null, { status: 499 });
    }

    console.error('[transcribe]', err instanceof Error ? err.message : err);

    if (err instanceof FfmpegMissingError) {
      return jsonError(
        'API_ERROR',
        'Audio conversion tool (ffmpeg) is not installed on the server.',
        500
      );
    }
    if (err instanceof FfmpegTranscodeError) {
      return jsonError(
        'INVALID_FORMAT',
        'Could not decode this audio file. The file may be corrupted or use an unsupported codec.',
        400
      );
    }

    if (err instanceof OpenAI.APIError) {
      if (err.status === 429) {
        return jsonError(
          'RATE_LIMIT',
          'Upstream rate limit hit. Wait a moment and retry.',
          429
        );
      }
      if (err.status && err.status >= 400 && err.status < 500) {
        const msg = err.message || '';
        if (/Invalid file format/i.test(msg)) {
          return jsonError(
            'INVALID_FORMAT',
            'OpenAI Whisper does not support this file format (likely a QuickTime/MOV container). Please convert the file to .mp3 or .m4a (e.g. with VLC, Audacity, or an online converter) and upload again.',
            400
          );
        }
        return jsonError('API_ERROR', 'The audio could not be processed.', 400);
      }
      return jsonError('API_ERROR', 'Upstream error. Please try again.', 502);
    }

    return jsonError('API_ERROR', 'Failed to process audio. Please try again.', 500);
  } finally {
    // Best-effort: delete the uploaded blob now that we're done with it.
    del(blobUrl).catch(() => {
      // ignore — Vercel storage is cheap, stale uploads can be cleaned later
    });
  }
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
