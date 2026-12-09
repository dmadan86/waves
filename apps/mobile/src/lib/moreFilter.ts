/** Business More search: keep tiles whose name contains the text, and drop emptied groups. */
export function filterMoreGroups<T extends { tiles: readonly { name: string }[] }>(
  groups: readonly T[],
  query: string,
): T[] {
  const q = query.trim().toLocaleLowerCase();
  if (!q) return [...groups];
  return groups
    .map((g) => ({ ...g, tiles: g.tiles.filter((x) => x.name.toLocaleLowerCase().includes(q)) }))
    .filter((g) => g.tiles.length > 0);
}
