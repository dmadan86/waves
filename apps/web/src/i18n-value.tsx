'use client';

/** The strings context itself, apart from `i18n-context.tsx` so each language can fill it. */

import { createContext, useContext, useMemo, type ReactNode } from 'react';

import type { Language, WebStrings } from '@/i18n';
import { setErrorLanguage } from '@/lib/errorLanguage';

interface Value {
  language: Language;
  locale: string;
  t: WebStrings;
}

export interface StringsProps {
  language: Language;
  locale: string;
  children: ReactNode;
}

const StringsContext = createContext<Value | null>(null);

export function StringsValue({ language, locale, t, children }: StringsProps & { t: WebStrings }) {
  setErrorLanguage(language);
  const value = useMemo<Value>(() => ({ language, locale, t }), [language, locale, t]);
  return <StringsContext.Provider value={value}>{children}</StringsContext.Provider>;
}

export function useStrings(): Value {
  const value = useContext(StringsContext);
  if (!value) throw new Error('useStrings must be used inside StringsProvider');
  return value;
}
