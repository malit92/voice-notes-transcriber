'use client';

import { Mic } from 'lucide-react';
import { ThemeToggle } from './ThemeToggle';

type Props = {
  onHome?: () => void;
};

export function Header({ onHome }: Props) {
  return (
    <header className="sticky top-0 z-40 border-b border-line/60 bg-bg/75 backdrop-blur-xl">
      <div className="max-w-[880px] mx-auto px-5 sm:px-8 h-14 flex items-center justify-between">
        <button
          type="button"
          onClick={onHome}
          aria-label="Go to home"
          className="flex items-center gap-2.5 rounded-lg -m-1 p-1 transition-opacity hover:opacity-80 focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:ring-offset-4 focus-visible:ring-offset-bg outline-none cursor-pointer"
        >
          <div className="w-7 h-7 rounded-lg bg-accent flex items-center justify-center shadow-card">
            <Mic className="w-3.5 h-3.5 text-white" strokeWidth={2.5} />
          </div>
          <span className="font-semibold text-[14px] tracking-[-0.01em]">
            Voice Notes
          </span>
        </button>
        <ThemeToggle />
      </div>
    </header>
  );
}
