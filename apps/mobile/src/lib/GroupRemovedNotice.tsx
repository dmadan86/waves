/**
 * Renders nothing: says "You are no longer in X" and leaves a group an admin removed you from, and
 * says so when the server left someone who had since left out of a bill this phone sent.
 */
import { useEffect } from 'react';
import { usePathname } from 'expo-router';

import { fill, useStrings } from '@/i18n';
import { insideRemovedGroup, onGroupsRemoved } from '@/lib/groupRemoved';
import { router } from '@/lib/navigation';
import { syncEngine } from '@/sync';
import { useToast } from '@/lib/toast';

export function GroupRemovedNotice() {
  const { t } = useStrings();
  const toast = useToast();
  const pathname = usePathname();

  useEffect(
    () =>
      onGroupsRemoved((groups) => {
        toast.show(fill(t.misc.removedFromGroup, { group: groups[0]?.name ?? t.misc.someone }));
        if (insideRemovedGroup(pathname, groups)) router.replace('/');
      }),
    [pathname, t, toast],
  );
  useEffect(() => syncEngine.onLeftOut(() => toast.show(t.expense.leftOutAfterSync)), [t, toast]);
  return null;
}
