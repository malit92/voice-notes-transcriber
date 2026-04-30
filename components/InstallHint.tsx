'use client';

import { useEffect, useState } from 'react';
import { Share, X } from 'lucide-react';

const STORAGE_KEY = 'vn:install-hint-dismissed';

function isIosSafari(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  const isIos = /iPad|iPhone|iPod/.test(ua);
  if (!isIos) return false;
  // Exclude Chrome / Firefox / Edge on iOS — they can't add to home screen.
  if (/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua)) return false;
  return /Safari/.test(ua);
}

function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  // iOS legacy
  const legacy = (
    navigator as Navigator & { standalone?: boolean }
  ).standalone;
  if (legacy === true) return true;
  // Modern PWA detection
  return window.matchMedia('(display-mode: standalone)').matches;
}

export function InstallHint() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!isIosSafari()) return;
    if (isStandalone()) return;
    try {
      if (localStorage.getItem(STORAGE_KEY) === '1') return;
    } catch {
      // ignore
    }
    // Slight delay so it doesn't pop in during initial paint.
    const t = setTimeout(() => setVisible(true), 1500);
    return () => clearTimeout(t);
  }, []);

  const dismiss = () => {
    setVisible(false);
    try {
      localStorage.setItem(STORAGE_KEY, '1');
    } catch {
      // ignore
    }
  };

  if (!visible) return null;

  return (
    <div
      role="dialog"
      aria-label="Install app hint"
      className="fixed inset-x-3 bottom-3 z-50 bg-surface border border-line rounded-2xl shadow-floating animate-fade-up"
      style={{
        paddingBottom: 'env(safe-area-inset-bottom)',
      }}
    >
      <div className="flex items-start gap-3 p-4">
        <div className="w-9 h-9 rounded-xl bg-accent-soft text-accent flex items-center justify-center shrink-0">
          <Share className="w-4 h-4" strokeWidth={2} />
        </div>
        <div className="flex-1 min-w-0 text-[13px] leading-[1.5] text-fg">
          <p className="font-medium mb-0.5">Install Voice Notes</p>
          <p className="text-fg-muted">
            Tap the <span className="font-medium text-fg">Share</span> icon, then{' '}
            <span className="font-medium text-fg">Add to Home Screen</span> for
            an app-like experience.
          </p>
        </div>
        <button
          onClick={dismiss}
          aria-label="Dismiss install hint"
          className="w-8 h-8 -m-1 rounded-lg flex items-center justify-center text-fg-muted hover:bg-surface-2 hover:text-fg transition-colors shrink-0"
        >
          <X className="w-4 h-4" strokeWidth={2} />
        </button>
      </div>
    </div>
  );
}
