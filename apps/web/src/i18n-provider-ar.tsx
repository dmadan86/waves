'use client';

import { ar } from '@/i18n-ar';
import { StringsValue, type StringsProps } from '@/i18n-value';

/** Arabic, as its own download. Loaded by `StringsProvider` for Arabic readers only. */
export default function ArabicStrings(props: StringsProps) {
  return <StringsValue {...props} t={ar} />;
}
