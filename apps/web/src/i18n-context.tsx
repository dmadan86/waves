'use client';

/**
 * Handing the server's answer down to the client pages.
 *
 * The language is decided once, on the server, from `Accept-Language` — see
 * `layout.tsx`. Three of the four pages are client components and cannot read
 * a request header, so the resolved language and locale come down through this
 * provider rather than being guessed a second time from `navigator.language`.
 *
 * Guessing twice is the bug this avoids: the server would render Arabic and the
 * client would re-render English on a phone whose browser UI language differs
 * from what it sends, and the page would visibly change its mind.
 *
 * English is part of every page. Each other language is its own download, named
 * in the server's HTML, so nobody fetches the three they do not read. The server
 * still renders the full text in the reader's language: `dynamic` without a
 * `loading` keeps that HTML on screen until the strings arrive and hydrate it.
 */

import dynamic from 'next/dynamic';

import { en, Language } from '@/i18n';
import { StringsValue, type StringsProps } from '@/i18n-value';

export { useStrings } from '@/i18n-value';

const TamilStrings = dynamic(() => import('@/i18n-provider-ta'));
const HindiStrings = dynamic(() => import('@/i18n-provider-hi'));
const ArabicStrings = dynamic(() => import('@/i18n-provider-ar'));

export function StringsProvider(props: StringsProps) {
  switch (props.language) {
    case Language.Ta:
      return <TamilStrings {...props} />;
    case Language.Hi:
      return <HindiStrings {...props} />;
    case Language.Ar:
      return <ArabicStrings {...props} />;
    default:
      return <StringsValue {...props} t={en} />;
  }
}
