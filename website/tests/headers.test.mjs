// Self-check (the website has no test runner):
//   node --experimental-strip-types website/tests/headers.test.mjs
import assert from 'node:assert/strict';

import nextConfig from '../next.config.ts';

const [{ headers }] = await nextConfig.headers();
const csp = headers.find((header) => header.key === 'Content-Security-Policy')?.value ?? '';
for (const directive of ["frame-ancestors 'none'", "object-src 'none'", "base-uri 'self'"]) {
  assert.ok(csp.includes(directive), `CSP is missing ${directive}`);
}
console.log('website headers ok');
