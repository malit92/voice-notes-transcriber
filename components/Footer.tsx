import { Lock } from 'lucide-react';

export function Footer() {
  return (
    <footer className="border-t border-line/60 mt-auto">
      <div className="max-w-[880px] mx-auto px-5 sm:px-8 py-10 sm:py-12">
        <div className="flex items-start gap-3">
          <Lock
            className="w-3.5 h-3.5 text-fg-subtle shrink-0 mt-[2px]"
            strokeWidth={2}
            aria-hidden
          />
          <div className="text-[12px] leading-[1.7] max-w-[640px]">
            <p className="font-medium text-fg-muted mb-1.5">
              Personal transcription tool
            </p>
            <p className="text-fg-subtle">
              Audio is sent to OpenAI Whisper for transcription, then to GPT-4 for
              clean-up. Files are not stored on this server. No analytics, no tracking,
              no cookies.
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}
