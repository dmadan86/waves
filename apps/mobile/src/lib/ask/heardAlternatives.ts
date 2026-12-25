/**
 * The recogniser's other readings of a spoken question, kept by its words for
 * the one moment the expense card needs them (to ask "Was it 30,044 or 3,004?").
 * In memory only; a typed question has none.
 */
const heard = new Map<string, readonly string[]>();

export function rememberAlternatives(text: string, alternatives: readonly string[]): void {
  if (alternatives.length === 0) return;
  heard.set(text.trim(), alternatives);
  // A session says a few dozen sentences at most.
  if (heard.size > 50) heard.delete(heard.keys().next().value as string);
}

export function alternativesFor(text: string): readonly string[] {
  return heard.get(text.trim()) ?? [];
}
