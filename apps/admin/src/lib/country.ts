const names = new Intl.DisplayNames(['en'], { type: 'region' });

/** 'JO' → '🇯🇴 Jordan'. Null for a missing or malformed code; a code Intl does not know keeps its flag and shows the code. */
export function countryLabel(code: string | null | undefined): string | null {
  const c = (code ?? '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(c)) return null;
  // Regional indicators sit 0x1F1A5 above their letters.
  const flag = String.fromCodePoint(...[...c].map((ch) => ch.charCodeAt(0) + 0x1f1a5));
  let name = c;
  try {
    name = names.of(c) ?? c;
  } catch {
    // Intl rejects codes it has no region for; show the code.
  }
  return `${flag} ${name}`;
}
