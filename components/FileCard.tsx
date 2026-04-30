'use client';

import { useEffect, useState } from 'react';
import { FileAudio, Play, X } from 'lucide-react';
import { Button } from './Button';
import { formatBytes, formatDuration } from '@/lib/format';

type Props = {
  file: File;
  onConfirm: (language: string) => void;
  onCancel: () => void;
};

const LANGUAGE_OPTIONS = [
  { value: 'auto', label: 'Auto detect' },
  { value: 'ru', label: 'Russian' },
  { value: 'en', label: 'English' },
  { value: 'es', label: 'Spanish' },
  { value: 'fr', label: 'French' },
  { value: 'de', label: 'German' },
  { value: 'ar', label: 'Arabic' },
  { value: 'tr', label: 'Turkish' },
  { value: 'uk', label: 'Ukrainian' },
  { value: 'pl', label: 'Polish' },
  { value: 'pt', label: 'Portuguese' },
  { value: 'it', label: 'Italian' },
  { value: 'zh', label: 'Chinese' },
  { value: 'ja', label: 'Japanese' },
];

export function FileCard({ file, onConfirm, onCancel }: Props) {
  const [duration, setDuration] = useState<number | null>(null);
  const [language, setLanguage] = useState<string>('ru');

  useEffect(() => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    audio.preload = 'metadata';

    const onMeta = () => {
      if (Number.isFinite(audio.duration)) setDuration(audio.duration);
    };
    audio.addEventListener('loadedmetadata', onMeta);
    audio.src = url;

    return () => {
      audio.removeEventListener('loadedmetadata', onMeta);
      URL.revokeObjectURL(url);
    };
  }, [file]);

  return (
    <section className="px-5 sm:px-8 py-12 sm:py-16 flex-1 flex items-start justify-center animate-fade-up">
      <div className="w-full max-w-[640px] bg-surface border border-line rounded-2xl p-6 sm:p-8 shadow-card">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-xl bg-accent-soft flex items-center justify-center shrink-0">
            <FileAudio className="w-6 h-6 text-accent" strokeWidth={1.75} />
          </div>
          <div className="flex-1 min-w-0">
            <p className="font-medium text-fg truncate text-[15px]">{file.name}</p>
            <p className="text-[13px] text-fg-subtle font-mono mt-1.5 tabular-nums tracking-wide">
              {formatBytes(file.size)}
              {duration !== null && (
                <>
                  <span className="mx-2 opacity-60">·</span>
                  {formatDuration(duration)}
                </>
              )}
            </p>
          </div>
          <button
            onClick={onCancel}
            aria-label="Remove file"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-fg-muted hover:bg-surface-2 hover:text-fg transition-colors shrink-0"
          >
            <X className="w-4 h-4" strokeWidth={2} />
          </button>
        </div>

        <div className="mt-6">
          <label
            htmlFor="language-select"
            className="block text-[12px] font-medium text-fg-muted mb-2 uppercase tracking-wider"
          >
            Language
          </label>
          <select
            id="language-select"
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="w-full sm:w-auto bg-surface-2 border border-line rounded-lg px-3 py-2 text-[14px] text-fg focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:ring-offset-2 focus-visible:ring-offset-bg outline-none cursor-pointer"
          >
            {LANGUAGE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <p className="text-[12px] text-fg-subtle mt-2">
            Setting this explicitly avoids language-detection mistakes on long or noisy recordings.
          </p>
        </div>

        <div className="mt-8 flex flex-col-reverse sm:flex-row gap-2 sm:justify-end">
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => onConfirm(language)}>
            <Play className="w-4 h-4" strokeWidth={2.5} />
            Transcribe
          </Button>
        </div>
      </div>
    </section>
  );
}
