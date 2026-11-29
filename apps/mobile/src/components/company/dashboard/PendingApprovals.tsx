/** Claims waiting for review: an owner sees all, a manager their team's (never their own). */

import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';

import { billDue, flagsForEntry } from '@waves/core';
import { IconButton, iconSize, useTheme } from '@waves/ui';

import { kindLabel } from '@/components/company/CompanyStatementView';
import { TitleRow, useMoney } from '@/components/company/dashboard/parts';
import { ListRow, StandardCard } from '@/components/standard';
import { useCompanySpend } from '@/data/companyCapital';
import { useReviewCompanyEntry } from '@/data/companyEntries';
import { useCompanyTags } from '@/data/companyTags';
import type { CompanyView } from '@/data/companyEntries';
import { displayName } from '@/data/types';
import { useStrings } from '@/i18n';
import { awaitingApprovals } from '@/lib/companyPending';
import { friendlyError } from '@/lib/errors';
import { router } from '@/lib/navigation';
import { useToast } from '@/lib/toast';

export function PendingApprovals({
  groupId,
  view,
  teaser = false,
}: {
  groupId: string;
  view: CompanyView;
  /** On Overview: the first few, with "View all" opening the Pending tab. */
  teaser?: boolean;
}) {
  const { t } = useStrings();
  const theme = useTheme();
  const toast = useToast();
  const review = useReviewCompanyEntry(groupId);
  const fmt = useMoney(view.currency);
  const tagLabel = useCompanyTags(groupId, view).label;
  const spend = useCompanySpend(groupId);
  const all = awaitingApprovals(view);
  const awaiting = teaser ? all.slice(0, 3) : all;
  if (awaiting.length === 0) return null;
  return (
    <View style={{ gap: 8 }}>
      <TitleRow
        title={`${t.company.pendingApprovals} · ${all.length}`}
        onViewAll={
          teaser && all.length > awaiting.length
            ? () => router.push(`/group/${groupId}/company-pending`)
            : undefined
        }
      />
      <StandardCard>
        {awaiting.map((e, i) => {
          const who = view.members.find((m) => m.id === e.memberId);
          const name = who ? displayName(who, null, null, t.misc.someone) : t.misc.someone;
          const flags = flagsForEntry(e, view.entries, view.policies, view.receiptEntryIds, spend);
          // One-tap approve from the list; a blocked or unsynced claim still opens the full view.
          const quick = !e.pending && !flags.some((f) => f.effect === 'block');
          return (
            <ListRow
              key={e.id}
              title={`${name} · ${kindLabel(t, e, tagLabel)}`}
              subtitle={[
                who?.employee_id,
                billDue(e, view.entries, view.policies, view.receiptEntryIds)
                  ? t.company.noBillYet
                  : null,
                flags.some((f) => f.code !== 'RECEIPT' && f.code !== 'COMPANY_CAP')
                  ? `! ${t.company.policyFlagged}`
                  : null,
                flags.some((f) => f.code === 'COMPANY_CAP') ? `! ${t.company.capOver}` : null,
              ]
                .filter(Boolean)
                .join(' · ')}
              amount={fmt(e.amount)}
              onPress={() => router.push(`/group/${groupId}/company-entry-view?entry=${e.id}`)}
              trailing={
                quick ? (
                  <IconButton
                    label={`${t.company.approve}: ${name}, ${fmt(e.amount)}`}
                    onPress={() =>
                      review.mutate(
                        { entryId: e.id, to: 'approved', expectedVersion: e.version },
                        {
                          onSuccess: () => toast.show(`${t.company.statusApproved} · ${name}`),
                          onError: (caught) =>
                            toast.show(
                              friendlyError(caught, t.company.couldNotSave, 'company.approve'),
                              'negative',
                            ),
                        },
                      )
                    }
                  >
                    <Ionicons
                      name="checkmark-circle"
                      size={iconSize.xl}
                      color={theme.color.brand}
                    />
                  </IconButton>
                ) : undefined
              }
              divider={i < awaiting.length - 1}
            />
          );
        })}
      </StandardCard>
    </View>
  );
}
