import { View } from 'react-native';
import { Button, Text, useTheme } from '@waves/ui';

import { canSetEmployment, employmentErrorKey, isNotEmployed } from '@/data/companyEmployment';
import { useGroup, useSetCompanyEmployment } from '@/data/hooks';
import { displayName, isViewer } from '@/data/types';
import { useStrings } from '@/i18n';
import { useViewerId } from '@/lib/auth';
import { useDialog } from '@/lib/dialog';

/** On the owner's invite screen: someone marked "not employed" must be marked as working again before an invite can bring them back. */
export function RestoreEmployees({ groupId }: { groupId: string }) {
  const theme = useTheme();
  const { t } = useStrings();
  const { notify } = useDialog();
  const { everyone } = useGroup(groupId);
  const viewerId = useViewerId();
  const mutation = useSetCompanyEmployment(groupId);
  const all = everyone.data ?? [];
  const me = all.find((m) => isViewer(m, viewerId)) ?? null;
  const people = all.filter((m) => isNotEmployed(m) && canSetEmployment(me, m, false));
  if (!people.length) return null;
  return (
    <View style={{ gap: theme.spacing.sm }}>
      <Text variant="subheading">{t.company.restoreTitle}</Text>
      <Text variant="caption" tone="muted">
        {t.company.restoreHint}
      </Text>
      {people.map((m) => (
        <View
          key={m.id}
          style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}
        >
          <Text style={{ flex: 1 }}>{displayName(m, null, null, t.misc.someone)}</Text>
          <Button
            label={t.company.markEmployed}
            variant="secondary"
            disabled={mutation.isPending}
            onPress={() =>
              void mutation
                .mutateAsync({ memberId: m.id, employed: true })
                .catch((error: unknown) =>
                  notify({
                    title: t.company.employmentFailed,
                    body: t.company[employmentErrorKey(error)],
                  }),
                )
            }
          />
        </View>
      ))}
    </View>
  );
}
