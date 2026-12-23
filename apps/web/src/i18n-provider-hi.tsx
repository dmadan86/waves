'use client';

import { hi } from '@/i18n-hi';
import { StringsValue, type StringsProps } from '@/i18n-value';

/** Hindi, as its own download. Loaded by `StringsProvider` for Hindi readers only. */
export default function HindiStrings(props: StringsProps) {
  return <StringsValue {...props} t={hi} />;
}
