import type { NextRequest } from 'next/server';
import OpenAI from 'openai';
import { env } from '@/lib/env';
import { rateLimit } from '@/lib/rate-limit';
import { validateAudioFile } from '@/lib/validation';
import { cleanupTranscript } from '@/lib/cleanup';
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

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return jsonError('INVALID_FORMAT', 'Could not parse the upload.', 400);
  }

  const file = formData.get('file');
  if (!(file instanceof File)) {
    return jsonError('INVALID_FORMAT', 'No audio file received.', 400);
  }

  const validation = validateAudioFile(file);
  if (!validation.ok) {
    return jsonError(validation.code, validation.message, 400);
  }

  const ALLOWED_LANGS = new Set([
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
  ]);
  const langRaw = formData.get('language');
  const languageInput =
    typeof langRaw === 'string' && ALLOWED_LANGS.has(langRaw) ? langRaw : 'auto';
  const language = languageInput === 'auto' ? undefined : languageInput;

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

        const MAX_ATTEMPTS = 3;
        let transcription: Awaited<
          ReturnType<typeof openai.audio.transcriptions.create>
        > | null = null;

        for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
          try {
            transcription = await openai.audio.transcriptions.create(
              {
                file,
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
          filename: file.name,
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

        if (err instanceof OpenAI.APIError) {
          if (err.status === 429) {
            return fail('RATE_LIMIT', 'Upstream rate limit hit. Wait a moment and retry.');
          }
          if (err.status && err.status >= 400 && err.status < 500) {
            return fail('API_ERROR', 'The audio could not be processed.');
          }
          return fail('API_ERROR', 'Upstream error. Please try again.');
        }

        fail('API_ERROR', 'Failed to process audio. Please try again.');
      } finally {
        req.signal.removeEventListener('abort', onAbort);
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
