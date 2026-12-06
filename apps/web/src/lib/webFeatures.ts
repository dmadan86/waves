import { redirect } from 'next/navigation';

/** Web features hidden until they are tested in the browser. Flip to true to bring one back. */
export const WEB_PERSONAL = false;
export const WEB_SECURITY = false;

// Not listed on purpose: /auth/two-step. It enforces company two-step at sign-in for owners who
// already turned it on, so hiding it would lock them out (or weaken their security).
const PERSONAL = ['/me'];
const SECURITY = ['/settings/two-step', '/settings/devices'];

const under = (href: string, root: string) => href === root || href.startsWith(`${root}/`);

/** True when the route or link belongs to a feature the flags hide. */
export function webHidden(href: string, flags = { WEB_PERSONAL, WEB_SECURITY }): boolean {
  return (
    (!flags.WEB_PERSONAL && PERSONAL.some((r) => under(href, r))) ||
    (!flags.WEB_SECURITY && SECURITY.some((r) => under(href, r)))
  );
}

/** Call at the top of a hidden page: a bookmarked URL goes home. */
export function guardWebRoute(href: string): void {
  if (webHidden(href)) redirect('/');
}
