'use client';

import { Check, Copy } from 'lucide-react';
import { useCopy } from '@/hooks/useCopy';

type Props = {
  title: string;
  onCopy?: () => string | Promise<string>;
  children: React.ReactNode;
  delayMs?: number;
};

export function ResultSection({ title, onCopy, children, delayMs = 0 }: Props) {
  const { copy, copied } = useCopy();

  const handleCopy = async () => {
    if (!onCopy) return;
    try {
      const text = await onCopy();
      if (text) await copy(text);
    } catch {
      // ignore
    }
  };

  return (
    <article
      className="bg-surface border border-line rounded-2xl p-6 sm:p-8 group shadow-card transition-shadow duration-200 hover:shadow-card-hover animate-fade-up"
      style={delayMs ? { animationDelay: `${delayMs}ms` } : undefined}
    >
      <div className="flex items-center justify-between mb-5">
        <h2 className="text-[11px] uppercase tracking-[0.1em] font-semibold text-fg-muted">
          {title}
        </h2>
        {onCopy && (
          <button
            onClick={handleCopy}
            aria-label={`Copy ${title}`}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-fg-subtle hover:bg-surface-2 hover:text-fg transition-all opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100 outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
          >
            {copied ? (
              <Check className="w-4 h-4 text-success" strokeWidth={2.5} />
            ) : (
              <Copy className="w-4 h-4" strokeWidth={2} />
            )}
          </button>
        )}
      </div>
      {children}
    </article>
  );
}
