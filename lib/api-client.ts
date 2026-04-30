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

type StreamEvent =
  | { stage: Exclude<Stage, 'completed' | 'uploading'> }
  | { stage: 'completed'; result: TranscriptionResult }
  | { stage: 'error'; error: { code?: string; message?: string } };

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

export async function transcribeFile(
  file: File,
  language: string,
  onStage: (stage: Stage) => void,
  signal?: AbortSignal
): Promise<TranscriptionResult> {
  onStage('uploading');

  // Upload directly to Vercel Blob via a signed token from /api/blob-upload.
  // This bypasses the 4.5 MB Vercel function body limit.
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

  let res: Response;
  try {
    res = await fetch('/api/transcribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        blobUrl: blob.url,
        filename: file.name,
        language,
      }),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new TranscriptionError('NETWORK', 'Network error. Check your connection.');
  }

  if (!res.ok) {
    let body: { error?: { code?: string; message?: string } } = {};
    try {
      body = await res.json();
    } catch {
      // ignore
    }
    throw new TranscriptionError(
      toErrorCode(body.error?.code),
      body.error?.message ?? `Request failed (${res.status}).`
    );
  }

  if (!res.body) {
    throw new TranscriptionError('API_ERROR', 'No response stream from the server.');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let result: TranscriptionResult | null = null;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let newlineIdx: number;
      while ((newlineIdx = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, newlineIdx).trim();
        buffer = buffer.slice(newlineIdx + 1);
        if (!line) continue;

        let event: StreamEvent;
        try {
          event = JSON.parse(line) as StreamEvent;
        } catch {
          continue;
        }

        if (event.stage === 'transcribing' || event.stage === 'cleaning') {
          onStage(event.stage);
        } else if (event.stage === 'completed') {
          onStage('completed');
          result = event.result;
        } else if (event.stage === 'error') {
          throw new TranscriptionError(
            toErrorCode(event.error?.code),
            event.error?.message ?? 'Transcription failed.'
          );
        }
      }
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // ignore — already released or aborted
    }
  }

  if (!result) {
    throw new TranscriptionError('API_ERROR', 'Server closed the stream without a result.');
  }

  return result;
}

type CleanResponse = {
  cleanTranscript: string;
  summary: { tldr: string; bullets: string[] };
  actionItems: { text: string }[];
};

export async function recleanTranscript(
  raw: string,
  signal?: AbortSignal
): Promise<CleanResponse> {
  let res: Response;
  try {
    res = await fetch('/api/clean', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ raw }),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new TranscriptionError('NETWORK', 'Network error. Check your connection.');
  }

  if (!res.ok) {
    let body: { error?: { code?: string; message?: string } } = {};
    try {
      body = await res.json();
    } catch {
      // ignore
    }
    throw new TranscriptionError(
      toErrorCode(body.error?.code),
      body.error?.message ?? `Request failed (${res.status}).`
    );
  }

  return (await res.json()) as CleanResponse;
}
