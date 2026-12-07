'use client';

/** Strings for one slice in all four languages; each slice keeps its own table so slices never share a file. */
import { useStrings } from '@/i18n-context';

export type Localized<T> = { en: T; ta: T; hi: T; ar: T };

export function useLocalized<T>(table: Localized<T>): T {
  const { language } = useStrings();
  return table[language as keyof Localized<T>] ?? table.en;
}
