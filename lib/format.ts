import type { TranscriptionResult } from '@/types';

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '—';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function buildPlainText(result: TranscriptionResult): string {
  const lines: string[] = [];
  lines.push(result.filename);
  lines.push('='.repeat(Math.min(result.filename.length, 60)));
  lines.push('');
  lines.push('TL;DR');
  lines.push(result.summary.tldr);
  lines.push('');

  if (result.summary.bullets.length > 0) {
    lines.push('Summary');
    result.summary.bullets.forEach((b) => lines.push(`- ${b}`));
    lines.push('');
  }

  if (result.actionItems.length > 0) {
    lines.push('Action Items');
    result.actionItems.forEach((a) => lines.push(`- [ ] ${a.text}`));
    lines.push('');
  }

  lines.push('Transcript');
  lines.push(result.cleanTranscript);

  return lines.join('\n');
}

export function buildMarkdown(result: TranscriptionResult): string {
  const lines: string[] = [];
  lines.push(`# ${result.filename}`);
  lines.push('');
  lines.push('## TL;DR');
  lines.push('');
  lines.push(`> ${result.summary.tldr}`);
  lines.push('');

  if (result.summary.bullets.length > 0) {
    lines.push('## Summary');
    lines.push('');
    result.summary.bullets.forEach((b) => lines.push(`- ${b}`));
    lines.push('');
  }

  if (result.actionItems.length > 0) {
    lines.push('## Action Items');
    lines.push('');
    result.actionItems.forEach((a) => lines.push(`- [ ] ${a.text}`));
    lines.push('');
  }

  lines.push('## Transcript');
  lines.push('');
  lines.push(result.cleanTranscript);
  lines.push('');
  lines.push('---');
  lines.push('');
  lines.push('### Raw transcript');
  lines.push('');
  lines.push(result.raw);
  lines.push('');

  return lines.join('\n');
}
