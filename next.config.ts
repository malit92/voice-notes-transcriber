import type { NextConfig } from 'next';

const isDev = process.env.NODE_ENV !== 'production';

const scriptSrc = isDev
  ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'"
  : "script-src 'self' 'unsafe-inline'";

// Vercel Blob client uploads go directly browser → blob host. Allow:
//   - https://vercel.com (the upload coordinator API @vercel/blob calls)
//   - https://blob.vercel-storage.com (legacy upload coordinator)
//   - https://*.public.blob.vercel-storage.com (public store hosts)
//   - https://*.private.blob.vercel-storage.com (private store hosts)
const blobHosts =
  'https://vercel.com ' +
  'https://blob.vercel-storage.com ' +
  'https://*.public.blob.vercel-storage.com ' +
  'https://*.private.blob.vercel-storage.com';

const connectSrc = isDev
  ? `connect-src 'self' ws: wss: ${blobHosts}`
  : `connect-src 'self' ${blobHosts}`;

const securityHeaders = [
  {
    key: 'X-Content-Type-Options',
    value: 'nosniff',
  },
  {
    key: 'X-Frame-Options',
    value: 'DENY',
  },
  {
    key: 'Referrer-Policy',
    value: 'no-referrer',
  },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(self), geolocation=(), interest-cohort=()',
  },
  {
    key: 'Content-Security-Policy',
    value: [
      "default-src 'self'",
      scriptSrc,
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "img-src 'self' data: blob:",
      connectSrc,
      "media-src 'self' blob:",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; '),
  },
];

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // ffmpeg-static computes its binary path via __dirname; if Next bundles
  // its index.js, __dirname becomes some chunks/ folder where the actual
  // binary doesn't sit. Mark it external so it stays in node_modules at
  // runtime and __dirname resolves correctly.
  serverExternalPackages: ['ffmpeg-static'],
  // Even with the package external, NFT only traces the JS — explicitly
  // include the native binary alongside the function bundle.
  outputFileTracingIncludes: {
    '/api/transcribe': ['./node_modules/ffmpeg-static/**/*'],
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: securityHeaders,
      },
    ];
  },
};

export default config;
