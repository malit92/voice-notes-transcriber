'use client';

import { ArrowDown } from 'lucide-react';
import { Button } from './Button';

export function Hero({ onCTA }: { onCTA: () => void }) {
  return (
    <section className="px-5 sm:px-8 pt-16 sm:pt-28 pb-12 sm:pb-20 max-w-[760px] mx-auto text-center animate-fade-up">
      <h1 className="text-[34px] sm:text-[56px] leading-[1.04] tracking-[-0.025em] font-semibold text-balance">
        Voice memos,
        <br className="hidden sm:inline" />{' '}
        <span className="text-fg-muted">structured.</span>
      </h1>

      <p className="mt-6 text-base sm:text-lg text-fg-muted leading-relaxed max-w-[460px] mx-auto text-pretty">
        Drop an audio file. Get a clean transcript, summary, and action items in seconds.
      </p>

      <div className="mt-9 sm:mt-10">
        <Button variant="primary" size="lg" onClick={onCTA}>
          <ArrowDown className="w-4 h-4" strokeWidth={2.5} />
          Upload audio
        </Button>
      </div>
    </section>
  );
}
