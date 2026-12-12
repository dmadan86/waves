/** Heuristics shared by the list/card/header guard tests. */

/** A per-row card: a Card/StandardCard opened within a `.map(` callback. */
export function perRowCard(text: string): boolean {
  const re = /\.map\(\s*\(?[\w{}, ]*\)?\s*=>[\s\S]{0,400}?<(StandardCard|Card)\b/g;
  return re.test(text);
}

/** A hand-drawn row divider: a border switched on the row's position. */
export function adHocRowDivider(text: string): boolean {
  return /border(Top|Bottom)Width:\s*(first|last|isLast|isFirst|index|i|!first|!last|divider)\b/.test(
    text,
  );
}
