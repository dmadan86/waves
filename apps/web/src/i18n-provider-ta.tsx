'use client';

import { ta } from '@/i18n-ta';
import { StringsValue, type StringsProps } from '@/i18n-value';

/** Tamil, as its own download. Loaded by `StringsProvider` for Tamil readers only. */
export default function TamilStrings(props: StringsProps) {
  return <StringsValue {...props} t={ta} />;
}
