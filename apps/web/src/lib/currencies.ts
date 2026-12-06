/**
 * Every currency the browser knows, named in the reader's language, with the
 * ones a group actually uses first. Names come from Intl, so there is no list to keep.
 */

const FALLBACK = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'AUD', 'CAD', 'JPY'];

export interface CurrencyOption {
  code: string;
  label: string;
}

function allCodes(): string[] {
  try {
    const supported = (Intl as unknown as { supportedValuesOf?: (key: string) => string[] })
      .supportedValuesOf;
    const codes = supported ? supported('currency') : [];
    return codes.length > 0 ? codes : FALLBACK;
  } catch {
    return FALLBACK;
  }
}

/** `featured` codes first (deduplicated, in order), then the rest A to Z by code. */
export function currencyOptions(
  locale: string,
  featured: readonly string[] = [],
): CurrencyOption[] {
  let names: Intl.DisplayNames | null = null;
  try {
    names = new Intl.DisplayNames([locale], { type: 'currency' });
  } catch {
    names = null;
  }
  const label = (code: string) => {
    const name = names?.of(code);
    return name && name !== code ? `${code} · ${name}` : code;
  };
  const first = [...new Set(featured.filter((code) => /^[A-Z]{3}$/.test(code)))];
  const rest = allCodes().filter((code) => !first.includes(code));
  return [...first, ...rest].map((code) => ({ code, label: label(code) }));
}
