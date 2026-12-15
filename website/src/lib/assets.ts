/**
 * Where the films and their posters are served from: the public R2 bucket.
 * Set `NEXT_PUBLIC_ASSETS_URL` (origin, no trailing slash) to move them. The
 * default is the openwaves.ai custom domain on that bucket. Read at build time;
 * next.config.ts allows the same origin for next/image.
 */
export const ASSETS_URL = (
  process.env.NEXT_PUBLIC_ASSETS_URL || 'https://assets.openwaves.ai'
).replace(/\/+$/, '');
