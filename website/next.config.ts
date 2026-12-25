import type { NextConfig } from 'next';

import { ASSETS_URL } from './src/lib/assets.ts';

/**
 * The marketing site is static-first: every page is a server component with no
 * data fetching, so the whole thing prerenders at build time and Vercel serves
 * it from the edge cache. Nothing here needs a runtime.
 */
const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Film posters on the asset host are resized by next/image (they are 1920px
  // JPEGs shown at phone width). Only that host's videos/ folder is allowed.
  images: {
    remotePatterns: [new URL(`${ASSETS_URL}/videos/**`)],
  },
  // Guessed short compare URLs (/en/compare/splitwise) go to the real page.
  // Site search for AI agents (Cloudflare AI Search over this site). /mcp is
  // already the Waves MCP page, so the search MCP lives at /search/mcp.
  async rewrites() {
    const aiSearch = 'https://00972264-5879-4200-81ab-de21521e09cf.search.ai.cloudflare.com';
    return {
      beforeFiles: [
        { source: '/search/mcp', destination: `${aiSearch}/mcp` },
        { source: '/search', destination: `${aiSearch}/search` },
      ],
    };
  },
  async redirects() {
    return [
      {
        source:
          '/:locale/compare/:slug(splitwise|tricount|settle-up|splid|spliit|kittysplit|splitkaro|godutch|google-pay|phonepe|venmo|spreadsheets)',
        destination: '/:locale/compare/waves-vs-:slug',
        permanent: true,
      },
      // Short tool names for calculators that already have a page. Temporary (307) on
      // purpose: browsers keep a 308 for good, and these may become the main addresses.
      { source: '/:locale/tools', destination: '/en/calculators', permanent: false },
      {
        source: '/:locale/tools/bill-splitter',
        destination: '/en/restaurant-bill-calculator',
        permanent: false,
      },
      {
        source: '/:locale/tools/trip-splitter',
        destination: '/en/trip-expense-calculator',
        permanent: false,
      },
      {
        source: '/:locale/tools/rent-splitter',
        destination: '/en/rent-split-calculator',
        permanent: false,
      },
      { source: '/:locale/home', destination: '/:locale/family', permanent: true },
      // The Company feature is now called Business; keep old links and search results alive.
      // A bare /companies is given a locale by the proxy first, then lands here.
      { source: '/:locale/companies', destination: '/:locale/business', permanent: true },
    ];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          // Same value as apps/web. HSTS is only honoured over HTTPS, so the plain-HTTP 308 to HTTPS carries none by design.
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
          // No popup on this site needs window.opener (outbound links are all noopener/noreferrer).
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
          // Audit L16: the directives that cannot break hydration. script-src needs nonces (L15).
          {
            key: 'Content-Security-Policy',
            value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'",
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
          },
        ],
      },
      // Share cards are for link previews, not search results.
      ...['/:locale/opengraph-image', '/:locale/:section/opengraph-image'].map((source) => ({
        source,
        headers: [{ key: 'X-Robots-Tag', value: 'noindex' }],
      })),
    ];
  },
};

export default nextConfig;
