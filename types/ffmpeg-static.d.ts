// `ffmpeg-static` is an optionalDependency: on platforms where its
// postinstall fails (e.g. win32-arm64) it isn't present in node_modules,
// which makes TypeScript's module resolution choke at build time even
// though the dynamic import is defensively wrapped in try/catch.
// Provide our own minimal declaration so the build passes everywhere.
declare module 'ffmpeg-static' {
  const path: string | null;
  export default path;
}
