import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '@waves/ui';

import { ListRow, StandardCard } from '@/components/standard';
import { useTicketBadge } from '@/data/companyTickets';
import { fill, useStrings } from '@/i18n';
import { router } from '@/lib/navigation';

/** An employee's way into Complaints (they have no More menu): the ones assigned to them or raised by them. */
export function ComplaintsRow({ groupId }: { groupId: string }) {
  const { t } = useStrings();
  const theme = useTheme();
  const badge = useTicketBadge(groupId);
  if (!badge.show) return null;
  const s = t.companyTickets;
  return (
    <StandardCard>
      <ListRow
        title={s.title}
        subtitle={badge.open ? fill(s.hubOpen, { n: badge.open }) : s.hubNone}
        leading={<Ionicons name="chatbubbles-outline" size={22} color={theme.color.brand} />}
        onPress={() => router.push(`/group/${groupId}/company-tickets`)}
      />
    </StandardCard>
  );
}
