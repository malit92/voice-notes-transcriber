import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';

let cachedFfmpegPath: string | null | undefined;

/**
 * Locate the ffmpeg binary. Tries:
 *   1. FFMPEG_PATH env var (explicit override)
 *   2. `@ffmpeg-installer/ffmpeg` (Linux/macOS/win32-x64 — Vercel runtime)
 *   3. Known winget install location on Windows (local dev on win32-arm64)
 *   4. `ffmpeg` from PATH (last resort)
 */
export async function findFfmpeg(): Promise<string | null> {
  if (cachedFfmpegPath !== undefined) return cachedFfmpegPath;

  const fromEnv = process.env.FFMPEG_PATH;
  if (fromEnv && existsSync(fromEnv)) {
    cachedFfmpegPath = fromEnv;
    return cachedFfmpegPath;
  }

  // ffmpeg-static downloads a single binary at install time for the host
  // platform. Declared as an optionalDependency so postinstall failure on
  // unsupported arches (e.g. win32-arm64) doesn't break `npm install` —
  // we just fall through to the winget lookup for local dev.
  try {
    const mod = (await import('ffmpeg-static')) as
      | { default?: string | null }
      | string;
    const staticPath =
      typeof mod === 'string' ? mod : (mod.default ?? null);
    if (staticPath && existsSync(staticPath)) {
      cachedFfmpegPath = staticPath;
      return cachedFfmpegPath;
    }
  } catch {
    // package not available on this platform — fall through
  }

  if (process.platform === 'win32') {
    const home = os.homedir();
    const wingetGlob = path.join(
      home,
      'AppData',
      'Local',
      'Microsoft',
      'WinGet',
      'Packages'
    );
    if (existsSync(wingetGlob)) {
      try {
        const dirs = readdirSync(wingetGlob);
        for (const d of dirs) {
          if (!d.startsWith('Gyan.FFmpeg_')) continue;
          const pkgDir = path.join(wingetGlob, d);
          for (const s of readdirSync(pkgDir)) {
            const candidate = path.join(pkgDir, s, 'bin', 'ffmpeg.exe');
            if (existsSync(candidate)) {
              cachedFfmpegPath = candidate;
              return cachedFfmpegPath;
            }
          }
        }
      } catch {
        // fall through
      }
    }
  }

  // Last resort: rely on PATH. spawn() will throw ENOENT if missing.
  cachedFfmpegPath = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  return cachedFfmpegPath;
}

export class FfmpegMissingError extends Error {
  constructor() {
    super(
      'ffmpeg is not installed. On Windows: run `winget install Gyan.FFmpeg`, then restart the dev server.'
    );
    this.name = 'FfmpegMissingError';
  }
}

export class FfmpegTranscodeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FfmpegTranscodeError';
  }
}

/**
 * Decode the source container/codec via ffmpeg and re-encode as MP3.
 *
 * MP4/MOV containers can have their `moov` atom at the end of the file, which
 * forces ffmpeg to seek backwards — impossible on a pipe. So we write the
 * input to a temp file, point ffmpeg at it, and stream MP3 from stdout.
 */
export async function transcodeToMp3(
  input: Buffer,
  signal?: AbortSignal
): Promise<Buffer> {
  const ffmpegBin = await findFfmpeg();
  if (!ffmpegBin) throw new FfmpegMissingError();

  const tmpInput = path.join(
    os.tmpdir(),
    `vn-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.bin`
  );
  await writeFile(tmpInput, input);

  try {
    return await new Promise<Buffer>((resolve, reject) => {
      const proc = spawn(
        ffmpegBin,
        [
          '-hide_banner',
          '-loglevel',
          'error',
          '-i',
          tmpInput,
          '-vn',
          '-map_metadata',
          '-1',
          '-acodec',
          'libmp3lame',
          '-q:a',
          '4',
          '-f',
          'mp3',
          'pipe:1',
        ],
        { windowsHide: true }
      );

      const stdoutChunks: Buffer[] = [];
      const stderrChunks: Buffer[] = [];

      const onAbort = () => {
        try {
          proc.kill('SIGKILL');
        } catch {
          // ignore
        }
      };
      if (signal) {
        if (signal.aborted) onAbort();
        else signal.addEventListener('abort', onAbort, { once: true });
      }

      proc.stdout.on('data', (d: Buffer) => stdoutChunks.push(d));
      proc.stderr.on('data', (d: Buffer) => stderrChunks.push(d));

      proc.on('error', (err: NodeJS.ErrnoException) => {
        if (signal) signal.removeEventListener('abort', onAbort);
        if (err.code === 'ENOENT') reject(new FfmpegMissingError());
        else reject(err);
      });

      proc.on('close', (code) => {
        if (signal) signal.removeEventListener('abort', onAbort);
        if (signal?.aborted) {
          reject(new DOMException('Aborted', 'AbortError'));
          return;
        }
        const stderr = Buffer.concat(stderrChunks).toString('utf-8').trim();
        const out = Buffer.concat(stdoutChunks);
        console.log(
          '[transcode] ffmpeg exit=%d input=%d bytes output=%d bytes%s',
          code,
          input.length,
          out.length,
          stderr ? ` stderr=${stderr.slice(0, 400)}` : ''
        );
        if (code !== 0) {
          reject(
            new FfmpegTranscodeError(
              `ffmpeg exited with code ${code}: ${stderr.slice(0, 500)}`
            )
          );
        } else if (out.length === 0) {
          reject(
            new FfmpegTranscodeError(
              `ffmpeg produced empty output: ${stderr.slice(0, 500) || 'no stderr'}`
            )
          );
        } else {
          resolve(out);
        }
      });
    });
  } finally {
    unlink(tmpInput).catch(() => {
      // best-effort cleanup
    });
  }
}
