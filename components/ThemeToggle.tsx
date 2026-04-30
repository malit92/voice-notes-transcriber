'use client';

import { Moon, Sun } from 'lucide-react';

declare global {
  interface Document {
    startViewTransition?: (callback: () => void) => { ready: Promise<void>; finished: Promise<void> };
  }
}

export function ThemeToggle() {
  const toggle = () => {
    const apply = () => {
      const isDark = document.documentElement.classList.contains('dark');
      const next = isDark ? 'light' : 'dark';
      document.documentElement.classList.toggle('dark', !isDark);
      try {
        localStorage.setItem('theme', next);
      } catch {
        // ignore (private mode, etc.)
      }
    };

    if (document.startViewTransition) {
      document.startViewTransition(apply);
    } else {
      apply();
    }
  };

  return (
    <button
      onClick={toggle}
      aria-label="Toggle theme"
      className="w-9 h-9 rounded-lg flex items-center justify-center text-fg-muted hover:bg-surface-2 hover:text-fg transition-colors focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:ring-offset-2 focus-visible:ring-offset-bg outline-none"
    >
      <Sun className="w-4 h-4 hidden dark:block" strokeWidth={2} />
      <Moon className="w-4 h-4 block dark:hidden" strokeWidth={2} />
    </button>
  );
}
