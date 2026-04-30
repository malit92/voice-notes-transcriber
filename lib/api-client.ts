import { upload } from '@vercel/blob/client';
import type { AppErrorCode, Stage, TranscriptionResult } from '@/types';

export class TranscriptionError extends Error {
  code: AppErrorCode;
  constructor(code: AppErrorCode, message: string) {
    super(message);
    this.name = 'TranscriptionError';
    this.code = code;
  }
}

const KNOWN_ERROR_CODES: AppErrorCode[] = [
  'INVALID_FORMAT',
  'FILE_TOO_LARGE',
  'NETWORK',
  'API_ERROR',
  'EMPTY_TRANSCRIPT',
  'RATE_LIMIT',
  'UNKNOWN',
];

function toErrorCode(code: string | undefined): AppErrorCode {
  return KNOWN_ERROR_CODES.includes(code as AppErrorCode)
    ? (code as AppErrorCode)
    : 'UNKNOWN';
}

async function postJson<T>(
  url: string,
  body: unknown,
  signal?: AbortSignal
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new TranscriptionError('NETWORK', 'Network error. Check your connection.');
  }

  if (!res.ok) {
    let parsed: { error?: { code?: string; message?: string } } = {};
    try {
      parsed = await res.json();
    } catch {
      // ignore
    }
    throw new TranscriptionError(
      toErrorCode(parsed.error?.code),
      parsed.error?.message ?? `Request failed (${res.status}).`
    );
  }

  return (await res.json()) as T;
}

type TranscribeResponse = {
  raw: string;
  durationSec: number;
  filename: string;
};

type CleanResponse = {
  cleanTranscript: string;
  summary: { tldr: string; bullets: string[] };
  actionItems: { text: string }[];
};

export async function transcribeFile(
  file: File,
  language: string,
  onStage: (stage: Stage) => void,
  signal?: AbortSignal
): Promise<TranscriptionResult> {
  onStage('uploading');

  // Step 1: upload directly to Vercel Blob via a signed token from
  // /api/blob-upload. Bypasses the 4.5 MB Vercel function body limit.
  let blob: { url: string };
  try {
    blob = await upload(file.name, file, {
      access: 'public',
      handleUploadUrl: '/api/blob-upload',
      contentType: file.type || undefined,
      abortSignal: signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new TranscriptionError(
      'NETWORK',
      err instanceof Error ? err.message : 'Upload failed.'
    );
  }

  // Step 2: Whisper transcription via /api/transcribe. The route deletes
  // the blob in its `finally` block once the response is sent.
  onStage('transcribing');
  const transcribed = await postJson<TranscribeResponse>(
    '/api/transcribe',
    { blobUrl: blob.url, filename: file.name, language },
    signal
  );

  // Step 3: gpt-4o cleanup via /api/clean. Splitting from /api/transcribe
  // gives each function its own 60s budget on Vercel Hobby — long audio
  // would otherwise time out the combined call.
  onStage('cleaning');
  const cleaned = await postJson<CleanResponse>(
    '/api/clean',
    { raw: transcribed.raw },
    signal
  );

  onStage('completed');
  return {
    filename: transcribed.filename,
    durationSec: transcribed.durationSec,
    raw: transcribed.raw,
    cleanTranscript: cleaned.cleanTranscript,
    summary: cleaned.summary,
    actionItems: cleaned.actionItems.map((it, i) => ({
      id: `ai-${i}`,
      text: it.text,
    })),
  };
}

export async function recleanTranscript(
  raw: string,
  signal?: AbortSignal
): Promise<CleanResponse> {
  return postJson<CleanResponse>('/api/clean', { raw }, signal);
}
