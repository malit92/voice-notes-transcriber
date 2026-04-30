import { handleUpload, type HandleUploadBody } from '@vercel/blob/client';
import { NextResponse, type NextRequest } from 'next/server';
import { rateLimit } from '@/lib/rate-limit';
import { ACCEPTED_EXTENSIONS, MAX_BYTES } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ALLOWED_CONTENT_TYPES = [
  'audio/mpeg',
  'audio/mp4',
  'audio/x-m4a',
  'audio/m4a',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/webm',
  'audio/ogg',
  'audio/flac',
  // QuickTime files renamed to .mp3 / .mp4 sometimes get this MIME.
  'video/mp4',
  'video/quicktime',
  'application/octet-stream',
];

export async function POST(request: NextRequest): Promise<NextResponse> {
  const ip =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    request.headers.get('x-real-ip') ??
    'local';

  if (!rateLimit(ip)) {
    return NextResponse.json(
      { error: { code: 'RATE_LIMIT', message: 'Too many requests.' } },
      { status: 429 }
    );
  }

  const body = (await request.json()) as HandleUploadBody;

  try {
    const jsonResponse = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname) => {
        const lower = pathname.toLowerCase();
        const hasValidExt = ACCEPTED_EXTENSIONS.some((ext) =>
          lower.endsWith(ext)
        );
        if (!hasValidExt) {
          throw new Error(
            `Unsupported extension. Use ${ACCEPTED_EXTENSIONS.join(', ')}.`
          );
        }
        return {
          allowedContentTypes: ALLOWED_CONTENT_TYPES,
          maximumSizeInBytes: MAX_BYTES,
          // Random suffix prevents collisions; Vercel Blob does this by
          // default but being explicit is cheap.
          addRandomSuffix: true,
        };
      },
      onUploadCompleted: async () => {
        // Nothing to record server-side — the client will pass the URL
        // straight to /api/transcribe, which deletes the blob when done.
      },
    });

    return NextResponse.json(jsonResponse);
  } catch (err) {
    return NextResponse.json(
      {
        error: {
          code: 'API_ERROR',
          message: err instanceof Error ? err.message : 'Upload setup failed.',
        },
      },
      { status: 400 }
    );
  }
}
