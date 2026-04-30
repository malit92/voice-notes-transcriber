import type OpenAI from 'openai';
import { z } from 'zod';

export const enhancedSchema = z.object({
  cleanTranscript: z.string().min(1),
  summary: z.object({
    tldr: z.string().min(1),
    bullets: z.array(z.string()).max(8),
  }),
  actionItems: z.array(z.object({ text: z.string() })).max(20),
});

export type EnhancedPayload = z.infer<typeof enhancedSchema>;

export const CLEANUP_SYSTEM_PROMPT = `You are an expert transcript editor. You receive a raw speech-to-text transcript and produce a clean, structured version.

Output STRICT JSON matching this schema (no markdown, no commentary):
{
  "cleanTranscript": string,
  "summary": { "tldr": string, "bullets": string[] },
  "actionItems": [ { "text": string } ]
}

Rules:
- Detect the source language and output everything in that same language.
- cleanTranscript: reformat the ENTIRE input into readable paragraphs (double newline between them). Fix obvious recognition errors and punctuation. Remove filler words (uh, um, you know). Preserve the speaker's meaning — never invent facts. CRITICAL: do not summarize, abridge, or omit content from cleanTranscript. The cleaned version must cover every point from the input, end-to-end. Length should be comparable to the input.
- summary.tldr: one sentence capturing the core message.
- summary.bullets: 3-5 short bullets (one sentence each).
- actionItems: only concrete tasks/todos explicitly mentioned. Empty array if none.`;

export async function cleanupTranscript(
  openai: OpenAI,
  model: string,
  raw: string,
  signal?: AbortSignal
): Promise<EnhancedPayload> {
  const completion = await openai.chat.completions.create(
    {
      model,
      response_format: { type: 'json_object' },
      temperature: 0.2,
      max_tokens: 16000,
      messages: [
        { role: 'system', content: CLEANUP_SYSTEM_PROMPT },
        { role: 'user', content: raw },
      ],
    },
    { signal }
  );

  const content = completion.choices[0]?.message?.content;
  if (!content) {
    throw new Error('Empty response from model.');
  }

  const parsedJson: unknown = JSON.parse(content);
  return enhancedSchema.parse(parsedJson);
}
