import { z } from 'zod';

const schema = z.object({
  OPENAI_API_KEY: z.string().min(1, 'OPENAI_API_KEY is required'),
  OPENAI_TRANSCRIBE_MODEL: z.string().default('whisper-1'),
  OPENAI_ENHANCE_MODEL: z.string().default('gpt-4o'),
});

type Env = z.infer<typeof schema>;

let cached: Env | undefined;

/**
 * Lazily validates environment variables on first call.
 * Throws a clear error if required keys are missing — only at request time,
 * never at import time, so `next build` doesn't fail without `.env.local`.
 */
export function env(): Env {
  if (cached) return cached;

  const parsed = schema.safeParse({
    OPENAI_API_KEY: process.env.OPENAI_API_KEY,
    OPENAI_TRANSCRIBE_MODEL: process.env.OPENAI_TRANSCRIBE_MODEL,
    OPENAI_ENHANCE_MODEL: process.env.OPENAI_ENHANCE_MODEL,
  });

  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  - ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new Error(
      `Invalid environment variables:\n${issues}\n\nCopy .env.example to .env.local and fill in the values.`
    );
  }

  cached = parsed.data;
  return cached;
}
