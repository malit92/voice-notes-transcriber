'use client';

import { AlertCircle, RefreshCw, X } from 'lucide-react';
import { Button } from './Button';
import type { AppError } from '@/types';

type Props = {
  error: AppError;
  file: File | null;
  onRetry: () => void;
  onReset: () => void;
};

// RATE_LIMIT intentionally excluded — retrying immediately would just hit the limit again.
const RETRYABLE: AppError['code'][] = ['NETWORK', 'API_ERROR', 'UNKNOWN'];

export function ErrorCard({ error, file, onRetry, onReset }: Props) {
  const canRetry = file !== null && RETRYABLE.includes(error.code);

  return (
    <section className="px-5 sm:px-8 py-12 sm:py-16 flex-1 flex items-start justify-center animate-fade-up">
      <div className="w-full max-w-[640px] bg-surface border border-line rounded-2xl p-6 sm:p-8 shadow-card">
        <div className="flex items-start gap-4">
          <div className="w-11 h-11 rounded-xl bg-danger-soft border border-danger/20 flex items-center justify-center shrink-0">
            <AlertCircle className="w-5 h-5 text-danger" strokeWidth={2} />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-[11px] uppercase tracking-[0.1em] font-semibold text-danger mb-1.5">
              Error
            </p>
            <p className="font-medium text-fg text-[15px] leading-relaxed text-pretty">
              {error.message}
            </p>
            {file && (
              <p className="text-[12px] text-fg-subtle font-mono mt-2 truncate tracking-wide">
                {file.name}
              </p>
            )}
            <div className="mt-6 flex flex-col-reverse sm:flex-row gap-2">
              {canRetry && (
                <Button variant="primary" onClick={onRetry}>
                  <RefreshCw className="w-4 h-4" strokeWidth={2} />
                  Retry
                </Button>
              )}
              <Button variant="ghost" onClick={onReset}>
                <X className="w-4 h-4" strokeWidth={2} />
                Start over
              </Button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
