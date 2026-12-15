import type { NextConfig } from 'next';

/**
 * The marketing site is static-first: every page is a server component with no
 * data fetching, so the whole thing prerenders at build time and Vercel serves
 * it from the edge cache. Nothing here needs a runtime.
 */
const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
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
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
          },
        ],
      },
      {
        // Locale pages get the full per-request policy from proxy.ts (src/lib/csp.ts).
        // Matching them here too would overwrite the nonce Next reads from the request.
        source: '/((?!(?:en|ta|hi|ar)(?:/|$)).*)',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
