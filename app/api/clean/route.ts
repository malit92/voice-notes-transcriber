import type { NextRequest } from 'next/server';
import OpenAI from 'openai';
import { z } from 'zod';
import { env } from '@/lib/env';
import { rateLimit } from '@/lib/rate-limit';
import { cleanupTranscript } from '@/lib/cleanup';

export const runtime = 'nodejs';
export const maxDuration = 60;
export const dynamic = 'force-dynamic';

const MAX_RAW_CHARS = 200_000;

const requestSchema = z.object({
  raw: z.string().min(1).max(MAX_RAW_CHARS),
});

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
    return jsonError(
      'INVALID_FORMAT',
      'Raw transcript is required and must be under 200,000 characters.',
      400
    );
  }

  let openai: OpenAI;
  let resolvedEnv: ReturnType<typeof env>;
  try {
    resolvedEnv = env();
    openai = new OpenAI({
      apiKey: resolvedEnv.OPENAI_API_KEY,
      maxRetries: 1,
      timeout: 240_000,
    });
  } catch (err) {
    console.error('[clean] env error:', err instanceof Error ? err.message : err);
    return jsonError('API_ERROR', 'Server is not configured. Contact the administrator.', 500);
  }

  try {
    const cleaned = await cleanupTranscript(
      openai,
      resolvedEnv.OPENAI_ENHANCE_MODEL,
      parsed.data.raw,
      req.signal
    );

    return new Response(
      JSON.stringify({
        cleanTranscript: cleaned.cleanTranscript,
        summary: cleaned.summary,
        actionItems: cleaned.actionItems,
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        },
      }
    );
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return new Response(null, { status: 499 });
    }

    console.error('[clean]', err instanceof Error ? err.message : err);

    if (err instanceof OpenAI.APIError) {
      if (err.status === 429) {
        return jsonError('RATE_LIMIT', 'Upstream rate limit hit. Wait a moment and retry.', 429);
      }
      if (err.status && err.status >= 400 && err.status < 500) {
        return jsonError('API_ERROR', 'The transcript could not be processed.', 400);
      }
      return jsonError('API_ERROR', 'Upstream error. Please try again.', 502);
    }

    return jsonError('API_ERROR', 'Failed to clean transcript. Please try again.', 500);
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
