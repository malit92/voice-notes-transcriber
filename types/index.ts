export type Stage = 'uploading' | 'transcribing' | 'cleaning' | 'completed';

export type ActionItem = {
  id: string;
  text: string;
};

export type Summary = {
  tldr: string;
  bullets: string[];
};

export type TranscriptionResult = {
  filename: string;
  durationSec: number;
  raw: string;
  cleanTranscript: string;
  summary: Summary;
  actionItems: ActionItem[];
};

export type AppErrorCode =
  | 'INVALID_FORMAT'
  | 'FILE_TOO_LARGE'
  | 'NETWORK'
  | 'API_ERROR'
  | 'EMPTY_TRANSCRIPT'
  | 'RATE_LIMIT'
  | 'UNKNOWN';

export type AppError = {
  code: AppErrorCode;
  message: string;
};

export type AppState =
  | { kind: 'idle' }
  | { kind: 'fileSelected'; file: File }
  | { kind: 'processing'; file: File; stage: Stage }
  | { kind: 'success'; file: File; result: TranscriptionResult }
  | { kind: 'error'; file: File | null; error: AppError };

export type AppAction =
  | { type: 'FILE_SELECTED'; file: File }
  | { type: 'START_PROCESSING'; file: File }
  | { type: 'STAGE_CHANGE'; stage: Stage }
  | { type: 'SUCCESS'; file: File; result: TranscriptionResult }
  | { type: 'ERROR'; file: File | null; error: AppError }
  | { type: 'RESET' };
