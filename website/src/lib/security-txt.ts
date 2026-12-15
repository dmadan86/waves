import { absoluteUrl, site } from '@/lib/site';

/** RFC 9116 security.txt. Expires is a year from build time; the weekly-or-better deploys keep it fresh. */
export function securityTxt(now = new Date()): string {
  const expires = new Date(now);
  expires.setUTCFullYear(expires.getUTCFullYear() + 1);
  return [
    `Contact: mailto:${site.supportEmail}`,
    `Contact: ${site.githubUrl}/security/advisories/new`,
    `Expires: ${expires.toISOString().replace(/\.\d{3}Z$/, 'Z')}`,
    'Preferred-Languages: en',
    `Policy: ${absoluteUrl('/en/security#report')}`,
    `Canonical: ${absoluteUrl('/.well-known/security.txt')}`,
    '',
  ].join('\n');
}

export function securityTxtResponse(): Response {
  return new Response(securityTxt(), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
