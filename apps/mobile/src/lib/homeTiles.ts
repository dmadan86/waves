/** Where Home's Family tile goes: the one family space, or the list when there are several. */
export function familyTileHref(ids: readonly string[]): string | null {
  if (ids.length === 0) return null;
  return ids.length === 1 ? `/group/${ids[0]}` : '/groups';
}

/** The Family tile's balance line, like a Groups row: owed to you, you owe, or settled. */
export function familyTileCaption(balance: bigint): {
  kind: 'owed' | 'owe' | 'settled';
  amount: bigint;
} {
  if (balance === 0n) return { kind: 'settled', amount: 0n };
  return balance > 0n ? { kind: 'owed', amount: balance } : { kind: 'owe', amount: -balance };
}
