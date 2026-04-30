export const ACCEPTED_EXTENSIONS = ['.m4a', '.mp3', '.wav', '.webm'] as const;
export const MAX_BYTES = 25 * 1024 * 1024; // OpenAI Whisper limit
export const MIN_BYTES = 1024; // Reject files smaller than 1 KB — almost certainly not real audio.

export type ValidationResult =
  | { ok: true }
  | {
      ok: false;
      code: 'INVALID_FORMAT' | 'FILE_TOO_LARGE';
      message: string;
    };

export function validateAudioFile(file: File): ValidationResult {
  if (!file || file.size === 0) {
    return { ok: false, code: 'INVALID_FORMAT', message: 'The file is empty.' };
  }

  if (file.size < MIN_BYTES) {
    return { ok: false, code: 'INVALID_FORMAT', message: 'File looks too small to contain audio.' };
  }

  if (file.size > MAX_BYTES) {
    return {
      ok: false,
      code: 'FILE_TOO_LARGE',
      message: `File is larger than 25 MB. Compress or split it first.`,
    };
  }

  const name = file.name.toLowerCase();
  const hasValidExt = ACCEPTED_EXTENSIONS.some((ext) => name.endsWith(ext));
  const hasAudioMime = file.type.startsWith('audio/');

  if (!hasValidExt && !hasAudioMime) {
    return {
      ok: false,
      code: 'INVALID_FORMAT',
      message: 'Unsupported format. Use .m4a, .mp3, .wav or .webm.',
    };
  }

  return { ok: true };
}
