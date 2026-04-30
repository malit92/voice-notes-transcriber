'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowUpToLine } from 'lucide-react';
import { validateAudioFile } from '@/lib/validation';

type Props = {
  onFile: (file: File) => void;
};

export function UploadZone({ onFile }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const errorTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleFile = useCallback(
    (file: File) => {
      const v = validateAudioFile(file);
      if (!v.ok) {
        setError(v.message);
        if (errorTimer.current) clearTimeout(errorTimer.current);
        errorTimer.current = setTimeout(() => setError(null), 4000);
        return;
      }
      setError(null);
      onFile(file);
    },
    [onFile]
  );

  useEffect(() => {
    return () => {
      if (errorTimer.current) clearTimeout(errorTimer.current);
    };
  }, []);

  useEffect(() => {
    let dragCounter = 0;

    const hasFiles = (e: DragEvent) => {
      const t = e.dataTransfer?.types;
      if (!t) return false;
      for (let i = 0; i < t.length; i++) {
        if (t[i] === 'Files') return true;
      }
      return false;
    };

    const onDragEnter = (e: DragEvent) => {
      e.preventDefault();
      if (!hasFiles(e)) return;
      dragCounter++;
      setDragActive(true);
    };

    const onDragLeave = () => {
      dragCounter = Math.max(0, dragCounter - 1);
      if (dragCounter === 0) setDragActive(false);
    };

    const onDragOver = (e: DragEvent) => {
      e.preventDefault();
    };

    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      dragCounter = 0;
      setDragActive(false);
      const f = e.dataTransfer?.files?.[0];
      if (f) handleFile(f);
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('drop', onDrop);

    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('drop', onDrop);
    };
  }, [handleFile]);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const f = e.clipboardData?.files?.[0];
      if (f) handleFile(f);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleFile]);

  return (
    <section
      id="upload"
      className="px-5 sm:px-8 pb-20 flex-1 flex items-center justify-center"
      style={{ scrollMarginTop: '80px' }}
    >
      <div
        role="button"
        tabIndex={0}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        aria-label="Upload audio file"
        className={`group relative w-full max-w-[640px] rounded-[20px] border border-dashed select-none cursor-pointer
          py-16 sm:py-24 px-6 flex flex-col items-center justify-center gap-4
          transition-all duration-300 ease-out
          focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:ring-offset-4 focus-visible:ring-offset-bg outline-none
          ${
            error
              ? 'border-danger bg-danger-soft'
              : dragActive
                ? 'border-accent bg-accent-soft scale-[1.005] shadow-card'
                : 'border-line-strong hover:border-accent hover:bg-accent-soft/40 hover:shadow-card'
          }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".m4a,.mp3,.wav,.webm,audio/*"
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleFile(f);
            e.target.value = '';
          }}
        />

        {error ? (
          <>
            <div className="w-12 h-12 rounded-2xl bg-danger/10 flex items-center justify-center">
              <AlertCircle className="w-6 h-6 text-danger" strokeWidth={1.75} />
            </div>
            <p className="text-danger text-sm font-medium text-center">{error}</p>
          </>
        ) : (
          <>
            <div
              className={`w-14 h-14 rounded-2xl flex items-center justify-center transition-all duration-300
                ${dragActive ? 'bg-accent text-white scale-110' : 'bg-surface-2 text-fg-subtle group-hover:bg-accent group-hover:text-white group-hover:scale-110'}`}
            >
              <ArrowUpToLine className="w-6 h-6" strokeWidth={1.75} />
            </div>
            <div className="text-center">
              <p className="text-[17px] font-medium text-fg tracking-[-0.005em]">
                {dragActive ? 'Release to upload' : 'Drop audio file here'}
              </p>
              <p className="text-sm text-fg-muted mt-1.5">
                or click to browse from your device
              </p>
            </div>
            <p className="text-[11px] text-fg-subtle font-mono mt-3 tabular-nums tracking-wider uppercase">
              m4a · mp3 · wav · webm  ·  ≤ 25 MB
            </p>
          </>
        )}
      </div>

      {dragActive && (
        <div
          aria-hidden
          className="fixed inset-0 z-50 pointer-events-none animate-fade-in"
          style={{
            background:
              'radial-gradient(ellipse at center, var(--color-accent-soft) 0%, transparent 70%)',
            boxShadow: 'inset 0 0 0 2px var(--color-accent)',
          }}
        />
      )}
    </section>
  );
}
