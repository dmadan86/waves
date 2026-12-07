// Self-check (the website has no test runner):
//   node --experimental-strip-types website/tests/headers.test.mjs
import assert from 'node:assert/strict';

import nextConfig from '../next.config.ts';

const [{ headers }] = await nextConfig.headers();
const csp = headers.find((header) => header.key === 'Content-Security-Policy')?.value ?? '';
for (const directive of ["frame-ancestors 'none'", "object-src 'none'", "base-uri 'self'"]) {
  assert.ok(csp.includes(directive), `CSP is missing ${directive}`);
}
// Vercel Web Analytics loads /_vercel/insights/script.js and posts to /_vercel/insights/*, both
// same-origin: any script-src / connect-src we add must keep 'self'.
for (const name of ['script-src', 'connect-src']) {
  const directive = csp.split(';').find((part) => part.trim().startsWith(`${name} `));
  assert.ok(
    !directive || directive.includes("'self'"),
    `${name} must allow 'self' for /_vercel/insights`,
  );
}
console.log('website headers ok');
