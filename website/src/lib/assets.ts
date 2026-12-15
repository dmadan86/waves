/**
 * Where the films and their posters are served from: the public R2 bucket.
 * Set `NEXT_PUBLIC_ASSETS_URL` (origin, no trailing slash) to move them, for
 * example to an openwaves.ai asset domain. It is read at build time, and
 * next.config.ts allows the same origin for next/image.
 */
export const ASSETS_URL = (
  process.env.NEXT_PUBLIC_ASSETS_URL || 'https://assets.wavs.co.in'
).replace(/\/+$/, '');
