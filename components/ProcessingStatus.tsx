'use client';

import { Check, Loader2, X } from 'lucide-react';
import { Button } from './Button';
import { formatBytes } from '@/lib/format';
import type { Stage } from '@/types';

const STAGES: { key: Stage; label: string }[] = [
  { key: 'uploading', label: 'Uploading file' },
  { key: 'transcribing', label: 'Transcribing audio' },
  { key: 'cleaning', label: 'Enhancing transcript' },
  { key: 'completed', label: 'Done' },
];

const ORDER: Record<Stage, number> = {
  uploading: 0,
  transcribing: 1,
  cleaning: 2,
  completed: 3,
};

const STAGE_HINT: Partial<Record<Stage, string>> = {
  transcribing: 'This usually takes 10–60 seconds, depending on length.',
  cleaning: 'Almost there — formatting and summarising.',
};

type Props = {
  file: File;
  stage: Stage;
  onCancel: () => void;
};

export function ProcessingStatus({ file, stage, onCancel }: Props) {
  const current = ORDER[stage];
  const showSkeleton = stage === 'transcribing' || stage === 'cleaning';

  return (
    <section className="px-5 sm:px-8 py-12 sm:py-16 flex-1 flex items-start justify-center animate-fade-up">
      <div className="w-full max-w-[640px] bg-surface border border-line rounded-2xl p-6 sm:p-8 shadow-card">
        <div className="mb-6 pb-6 border-b border-line">
          <p className="font-medium text-fg truncate text-[15px]">{file.name}</p>
          <p className="text-[13px] text-fg-subtle font-mono mt-1.5 tabular-nums tracking-wide">
            {formatBytes(file.size)}
          </p>
        </div>

        <ul className="space-y-3.5" role="status" aria-live="polite">
          {STAGES.map((s, i) => {
            const isDone = i < current;
            const isActive = i === current;

            return (
              <li key={s.key} className="flex items-center gap-3">
                <div className="w-5 h-5 shrink-0 flex items-center justify-center">
                  {isDone && (
                    <div className="w-5 h-5 rounded-full bg-success/15 flex items-center justify-center animate-fade-in">
                      <Check
                        className="w-3 h-3 text-success"
                        strokeWidth={3}
                      />
                    </div>
                  )}
                  {isActive && (
                    <Loader2
                      className="w-4 h-4 text-accent animate-spin"
                      strokeWidth={2}
                    />
                  )}
                  {!isDone && !isActive && (
                    <div className="w-1.5 h-1.5 rounded-full bg-line-strong" />
                  )}
                </div>
                <span
                  className={`text-[14px] transition-colors ${
                    isActive
                      ? 'text-fg font-medium'
                      : isDone
                        ? 'text-fg-muted'
                        : 'text-fg-subtle'
                  }`}
                >
                  {s.label}
                </span>
              </li>
            );
          })}
        </ul>

        {STAGE_HINT[stage] && (
          <p className="mt-6 text-[13px] text-fg-subtle leading-relaxed animate-fade-in">
            {STAGE_HINT[stage]}
          </p>
        )}

        {showSkeleton && (
          <div
            className="mt-6 pt-6 border-t border-line space-y-2.5"
            aria-hidden
          >
            <div className="skeleton h-3 w-full" />
            <div className="skeleton h-3 w-[88%]" />
            <div className="skeleton h-3 w-[94%]" />
            <div className="skeleton h-3 w-[72%]" />
          </div>
        )}

        <div className="mt-6 pt-6 border-t border-line flex justify-end">
          <Button variant="ghost" size="sm" onClick={onCancel} aria-label="Cancel">
            <X className="w-3.5 h-3.5" strokeWidth={2} />
            Cancel
          </Button>
        </div>
      </div>
    </section>
  );
}
