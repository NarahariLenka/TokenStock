// Replaced at build time by esbuild `define`; falls back for tests.
declare const __TOKENSTOCK_VERSION__: string | undefined;
export const VERSION: string = typeof __TOKENSTOCK_VERSION__ !== 'undefined' ? __TOKENSTOCK_VERSION__ : '1.0.0-dev';
