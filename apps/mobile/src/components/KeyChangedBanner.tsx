import { useQuery } from '@tanstack/react-query';
import { Pressable } from 'react-native';
import { Text, useTheme } from '@waves/ui';
import { useStrings } from '@/i18n';
import { router } from '@/lib/navigation';
import { getTrustState } from '@/e2ee/trust';

/** Trust on first use: a later key change in this space is announced here; verifying stays optional. */
export function KeyChangedBanner({ groupId }: { groupId: string }) {
  const theme = useTheme();
  const { t } = useStrings();
  const state = useQuery({
    queryKey: ['e2ee-trust-banner', groupId],
    queryFn: () => getTrustState(groupId).catch(() => null),
    refetchInterval: 60_000,
  });
  const changed = state.data?.members.some((m) =>
    m.devices.some((d) => d.status === 'quarantined'),
  );
  if (!changed) return null;
  return (
    <Pressable
      testID="key-changed-banner"
      accessibilityRole="button"
      onPress={() => router.push('/settings/phones')}
      style={{
        padding: theme.spacing.md,
        marginBottom: theme.spacing.md,
        borderRadius: theme.radius.lg,
        backgroundColor: theme.color.brandSoft,
      }}
    >
      <Text style={{ fontWeight: '700' }}>{t.e2eeTrust.keyChangedNotice}</Text>
    </Pressable>
  );
}
