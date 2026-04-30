'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Copy,
  Download,
  Plus,
  RefreshCw,
  Loader2,
} from 'lucide-react';
import { Button } from './Button';
import { ResultSection } from './ResultSection';
import { useCopy } from '@/hooks/useCopy';
import { useStoredState } from '@/hooks/useStoredState';
import { downloadFile } from '@/lib/download';
import { buildMarkdown, buildPlainText, formatDuration } from '@/lib/format';
import { recleanTranscript, TranscriptionError } from '@/lib/api-client';
import type { TranscriptionResult } from '@/types';

type Props = {
  result: TranscriptionResult;
  onNew: () => void;
  onResultUpdate?: (result: TranscriptionResult) => void;
};

const STORAGE_KEY = (filename: string) => `vn:actions:${filename}`;

function sanitizeFilename(name: string): string {
  return name.replace(/[\\/:*?"<>|\x00-\x1F]/g, '_').slice(0, 200) || 'transcript';
}

export function ResultView({ result, onNew, onResultUpdate }: Props) {
  const [showRaw, setShowRaw] = useState(false);
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [recleaning, setRecleaning] = useState(false);
  const [recleanError, setRecleanError] = useState<string | null>(null);
  const recleanAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      recleanAbortRef.current?.abort();
    };
  }, []);

  const handleReclean = async () => {
    if (!onResultUpdate || recleaning) return;
    recleanAbortRef.current?.abort();
    const controller = new AbortController();
    recleanAbortRef.current = controller;
    setRecleaning(true);
    setRecleanError(null);
    try {
      const cleaned = await recleanTranscript(result.raw, controller.signal);
      if (controller.signal.aborted) return;
      onResultUpdate({
        ...result,
        cleanTranscript: cleaned.cleanTranscript,
        summary: cleaned.summary,
        actionItems: cleaned.actionItems.map((it, i) => ({
          id: `ai-${i}`,
          text: it.text,
        })),
      });
    } catch (err) {
      if (controller.signal.aborted) return;
      if (err instanceof DOMException && err.name === 'AbortError') return;
      const msg =
        err instanceof TranscriptionError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Failed to re-clean.';
      setRecleanError(msg);
    } finally {
      setRecleaning(false);
    }
  };

  const initialDoneMap = useMemo(
    () => Object.fromEntries(result.actionItems.map((a) => [a.id, false])),
    [result.actionItems]
  );

  const [doneMap, setDoneMap] = useStoredState<Record<string, boolean>>(
    STORAGE_KEY(result.filename),
    initialDoneMap
  );

  const downloadRef = useRef<HTMLDivElement>(null);
  const firstMenuItemRef = useRef<HTMLButtonElement>(null);
  const { copy } = useCopy();

  useEffect(() => {
    if (!downloadOpen) return;
    firstMenuItemRef.current?.focus();
    const onClick = (e: MouseEvent) => {
      if (!downloadRef.current?.contains(e.target as Node)) {
        setDownloadOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDownloadOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [downloadOpen]);

  const baseName = sanitizeFilename(result.filename.replace(/\.[^.]+$/, ''));

  const summaryText = [
    result.summary.tldr,
    '',
    ...result.summary.bullets.map((b) => `• ${b}`),
  ].join('\n');

  const actionsText = result.actionItems
    .map((a) => `${doneMap[a.id] ? '[x]' : '[ ]'} ${a.text}`)
    .join('\n');

  const metaParts: string[] = [];
  if (result.durationSec > 0) metaParts.push(formatDuration(result.durationSec));
  if (result.actionItems.length > 0) {
    metaParts.push(
      `${result.actionItems.length} action ${result.actionItems.length === 1 ? 'item' : 'items'}`
    );
  }

  // Stagger animation delays for sections.
  let delay = 0;
  const nextDelay = () => {
    const d = delay;
    delay += 60;
    return d;
  };

  return (
    <section className="px-5 sm:px-8 pt-10 sm:pt-14 pb-32 sm:pb-32 max-w-[760px] mx-auto w-full">
      <header
        className="mb-8 sm:mb-10 animate-fade-up"
        style={{ animationDelay: `${nextDelay()}ms` }}
      >
        <h1 className="text-[22px] sm:text-[28px] font-semibold tracking-[-0.015em] leading-[1.2] break-all text-balance">
          {result.filename}
        </h1>
        {metaParts.length > 0 && (
          <p className="text-[13px] text-fg-subtle font-mono mt-2 tabular-nums tracking-wide">
            {metaParts.join('  ·  ')}
          </p>
        )}
      </header>

      <div className="space-y-3 sm:space-y-4">
        <ResultSection title="Summary" onCopy={() => summaryText} delayMs={nextDelay()}>
          <div className="relative pl-5 -ml-1">
            <span className="absolute left-0 top-1 bottom-1 w-[3px] rounded-full bg-accent" />
            <p className="text-[17px] sm:text-[19px] leading-[1.5] font-medium text-fg tracking-[-0.005em] text-pretty">
              {result.summary.tldr}
            </p>
          </div>
          {result.summary.bullets.length > 0 && (
            <ul className="mt-6 space-y-3">
              {result.summary.bullets.map((b, i) => (
                <li
                  key={i}
                  className="flex gap-3.5 text-[15px] leading-[1.6] text-fg text-pretty"
                >
                  <span className="text-fg-subtle shrink-0 select-none mt-[2px]">
                    ›
                  </span>
                  <span>{b}</span>
                </li>
              ))}
            </ul>
          )}
        </ResultSection>

        {result.actionItems.length > 0 && (
          <ResultSection
            title="Action Items"
            onCopy={() => actionsText}
            delayMs={nextDelay()}
          >
            <ul className="space-y-0.5">
              {result.actionItems.map((a) => {
                const isDone = !!doneMap[a.id];
                return (
                  <li key={a.id}>
                    <label className="flex items-start gap-3 cursor-pointer py-2 px-2 -mx-2 rounded-lg hover:bg-surface-2 transition-colors">
                      <input
                        type="checkbox"
                        checked={isDone}
                        onChange={(e) =>
                          setDoneMap((prev) => ({
                            ...prev,
                            [a.id]: e.target.checked,
                          }))
                        }
                        className="w-[18px] h-[18px] mt-[3px] accent-accent shrink-0 cursor-pointer"
                      />
                      <span
                        className={`text-[15px] leading-[1.5] transition-all ${
                          isDone ? 'line-through text-fg-subtle' : 'text-fg'
                        }`}
                      >
                        {a.text}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </ResultSection>
        )}

        <ResultSection
          title="Transcript"
          onCopy={() => result.cleanTranscript}
          delayMs={nextDelay()}
        >
          <div className="text-[17px] sm:text-[18px] leading-[1.75] text-fg whitespace-pre-wrap [overflow-wrap:anywhere] text-pretty selection:bg-accent-soft">
            {result.cleanTranscript}
          </div>
        </ResultSection>

        <div
          className="bg-surface border border-line rounded-2xl overflow-hidden shadow-card animate-fade-up"
          style={{ animationDelay: `${nextDelay()}ms` }}
        >
          <button
            onClick={() => setShowRaw(!showRaw)}
            className="w-full px-6 sm:px-8 py-5 flex items-center justify-between text-left hover:bg-surface-2 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:ring-inset"
            aria-expanded={showRaw}
          >
            <span className="text-[11px] uppercase tracking-[0.1em] font-semibold text-fg-muted">
              Raw transcript
            </span>
            <ChevronDown
              className={`w-4 h-4 text-fg-subtle transition-transform duration-200 ${showRaw ? 'rotate-180' : ''}`}
              strokeWidth={2}
            />
          </button>
          {showRaw && (
            <div className="px-6 sm:px-8 pb-6 sm:pb-8 -mt-1 animate-fade-in space-y-4">
              {onResultUpdate && (
                <div className="flex flex-col gap-2 pt-1">
                  <div className="flex items-center gap-3 flex-wrap">
                    <Button
                      variant="ghost"
                      onClick={handleReclean}
                      disabled={recleaning}
                      aria-label="Re-clean transcript from raw"
                    >
                      {recleaning ? (
                        <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} />
                      ) : (
                        <RefreshCw className="w-4 h-4" strokeWidth={2} />
                      )}
                      {recleaning ? 'Re-cleaning…' : 'Re-clean from raw'}
                    </Button>
                    <span className="text-[12px] text-fg-subtle">
                      Re-runs only the cleanup step on the raw text. No re-upload.
                    </span>
                  </div>
                  {recleanError && (
                    <p className="text-[13px] text-danger">{recleanError}</p>
                  )}
                </div>
              )}
              <p className="text-[13px] leading-[1.7] text-fg-muted font-mono whitespace-pre-wrap [overflow-wrap:anywhere]">
                {result.raw}
              </p>
            </div>
          )}
        </div>
      </div>

      <div
        className="fixed bottom-0 inset-x-0 z-30 border-t border-line bg-bg/85 backdrop-blur-xl
          sm:bottom-6 sm:inset-x-0 sm:border-0 sm:bg-transparent sm:backdrop-blur-0 sm:flex sm:justify-center sm:pointer-events-none"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div className="px-5 py-3 flex items-center gap-2 justify-end sm:p-2 sm:bg-surface sm:border sm:border-line sm:rounded-2xl sm:shadow-floating sm:pointer-events-auto sm:gap-1">
          <Button
            variant="ghost"
            onClick={onNew}
            aria-label="Start new transcription"
          >
            <Plus className="w-4 h-4" strokeWidth={2} />
            <span className="hidden sm:inline">New</span>
          </Button>
          <Button
            variant="ghost"
            onClick={() => copy(buildPlainText(result))}
            aria-label="Copy all"
          >
            <Copy className="w-4 h-4" strokeWidth={2} />
            <span className="hidden sm:inline">Copy all</span>
          </Button>
          <div ref={downloadRef} className="relative">
            <Button
              variant="primary"
              onClick={() => setDownloadOpen((v) => !v)}
              aria-haspopup="menu"
              aria-expanded={downloadOpen}
            >
              <Download className="w-4 h-4" strokeWidth={2} />
              Download
              <ChevronDown
                className={`w-3 h-3 transition-transform ${downloadOpen ? 'rotate-180' : ''}`}
                strokeWidth={2.5}
              />
            </Button>
            {downloadOpen && (
              <div
                role="menu"
                className="absolute bottom-full right-0 mb-2 min-w-[220px] bg-surface border border-line rounded-xl shadow-floating overflow-hidden animate-fade-in"
              >
                <button
                  ref={firstMenuItemRef}
                  role="menuitem"
                  className="w-full px-4 py-3 text-left text-[14px] text-fg hover:bg-surface-2 focus:bg-surface-2 outline-none transition-colors"
                  onClick={() => {
                    downloadFile(`${baseName}.txt`, buildPlainText(result));
                    setDownloadOpen(false);
                  }}
                >
                  <span className="flex items-center justify-between">
                    Download .txt
                    <span className="text-[11px] font-mono text-fg-subtle">TXT</span>
                  </span>
                </button>
                <button
                  role="menuitem"
                  className="w-full px-4 py-3 text-left text-[14px] text-fg hover:bg-surface-2 focus:bg-surface-2 outline-none transition-colors"
                  onClick={() => {
                    downloadFile(
                      `${baseName}.md`,
                      buildMarkdown(result),
                      'text/markdown'
                    );
                    setDownloadOpen(false);
                  }}
                >
                  <span className="flex items-center justify-between">
                    Download .md
                    <span className="text-[11px] font-mono text-fg-subtle">MD</span>
                  </span>
                </button>
                <div className="h-px bg-line" />
                <button
                  role="menuitem"
                  className="w-full px-4 py-3 text-left text-[14px] text-fg-muted hover:bg-surface-2 focus:bg-surface-2 hover:text-fg outline-none transition-colors"
                  onClick={() => {
                    copy(buildMarkdown(result));
                    setDownloadOpen(false);
                  }}
                >
                  Copy as Markdown
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
