import { supabase } from '@/lib/waves';

/**
 * Whether a group the reader cannot open is one that was deleted. `group()`
 * answers null for both a deleted group and one the reader is not in, but a
 * member can still read the tombstone (ADR-004), so a visible `deleted_at`
 * means "deleted" and no row means "not yours".
 */
export async function isGroupDeleted(groupId: string): Promise<boolean> {
  try {
    const { data } = await supabase.from('groups').select('deleted_at').eq('id', groupId).limit(1);
    return Boolean((data as { deleted_at: string | null }[] | null)?.[0]?.deleted_at);
  } catch {
    return false;
  }
}
