import type { Metadata, Viewport } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const inter = Inter({
  subsets: ['latin', 'cyrillic'],
  variable: '--font-inter',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Voice Notes Transcriber',
  description:
    'Premium AI transcription for your voice memos. Drop a recording, get a clean transcript with summary and action items.',
  robots: { index: false, follow: false },
  manifest: '/manifest.json',
  applicationName: 'Voice Notes',
  appleWebApp: {
    capable: true,
    title: 'Voice Notes',
    statusBarStyle: 'black-translucent',
  },
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/favicon-32.png', type: 'image/png', sizes: '32x32' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#FAFAF9' },
    { media: '(prefers-color-scheme: dark)', color: '#0A0A0A' },
  ],
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

const themeBootstrap = `
(function() {
  try {
    var stored = localStorage.getItem('theme');
    var prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    var isDark = stored === 'dark' || (stored === null && prefersDark);
    if (isDark) document.documentElement.classList.add('dark');
  } catch (_) {}
})();
`.trim();

const dropGuard = `
(function() {
  var prevent = function(e) { e.preventDefault(); };
  window.addEventListener('dragover', prevent, false);
  window.addEventListener('drop', prevent, false);
})();
`.trim();

// Service worker registration. Skip in dev (Next.js HMR conflicts with SW
// caching of /_next/* chunks). Production-only registration is fine — it's
// what triggers the install prompt anyway.
const swRegister = `
(function() {
  if ('serviceWorker' in navigator && location.hostname !== 'localhost' && location.protocol === 'https:') {
    window.addEventListener('load', function() {
      navigator.serviceWorker.register('/sw.js').catch(function(){});
    });
  }
})();
`.trim();

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Legacy iOS (< 16.4) still expects this exact name; Next's
            metadata API only emits the modern `mobile-web-app-capable`. */}
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <script dangerouslySetInnerHTML={{ __html: themeBootstrap }} />
        <script dangerouslySetInnerHTML={{ __html: dropGuard }} />
        <script dangerouslySetInnerHTML={{ __html: swRegister }} />
      </head>
      <body className={`${inter.variable} ${jetbrainsMono.variable} antialiased`}>
        {children}
      </body>
    </html>
  );
}
