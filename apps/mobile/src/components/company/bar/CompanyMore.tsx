import { useState } from 'react';
import { useWindowDimensions, View } from 'react-native';

import { Text, useTheme } from '@waves/ui';

import { useMoney } from '@/components/company/dashboard/parts';
import { SectionShell } from '@/components/company/bar/SectionShell';
import {
  ActionGrid,
  ActionSearch,
  ACTION_GAP as GAP,
  ActionTileButton,
  SectionHeader,
  actionTileWidth,
} from '@/components/standard';
import { useClientMoney, useCompanyClients, useFollowUps } from '@/data/companyClients';
import { useTicketBadge } from '@/data/companyTickets';
import { useUnpaidBills } from '@/data/companyDocuments';
import { useCompanyEntries } from '@/data/companyEntries';
import { useCompanyVendors } from '@/data/companyVendors';
import { fill, useStrings } from '@/i18n';
import type { ActionColor } from '@/lib/allActions';
import { usePendingCount } from '@/lib/companyPending';
import { filterMoreGroups } from '@/lib/moreFilter';
import { router } from '@/lib/navigation';

interface Tile {
  readonly name: string;
  readonly icon: string;
  /** A count for things needing action (red) or a running total. */
  readonly badge?: { n: number; red?: boolean };
  /** Not drawn on the tile; read out with its name. */
  readonly sub?: string;
  readonly onPress: () => void;
}
interface Group {
  readonly label: string;
  readonly sub: string;
  readonly color: ActionColor;
  readonly tiles: Tile[];
}

/** The company menu: everything the bar does not carry, in four groups (Money in, Money out, Team, Books). */
export function CompanyMore({ groupId }: { groupId: string }) {
  const view = useCompanyEntries(groupId);
  const vendors = useCompanyVendors(groupId);
  const clients = useCompanyClients(groupId);
  const clientMoney = useClientMoney(groupId);
  const followUps = useFollowUps(groupId);
  const complaints = useTicketBadge(groupId);
  const unpaid = useUnpaidBills(groupId);
  const pending = usePendingCount(groupId);
  const fmt = useMoney(view.currency);
  const { t } = useStrings();
  const h = t.companyClients;
  const theme = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const [query, setQuery] = useState('');
  const tileW = actionTileWidth(width, fontScale);
  const go = (route: string) => () => router.push(`/group/${groupId}/${route}`);
  const owed = [...vendors.balances.values()].reduce((a, b) => (b > 0n ? a + b : a), 0n);
  const due = followUps.dueToday + followUps.overdue;

  const groups = (
    [
      {
        label: h.hubMoneyIn,
        sub: h.hubInSub,
        color: 'green',
        tiles: [
          ...(clients.canAdd
            ? [
                {
                  name: h.title,
                  icon: 'people-outline',
                  sub:
                    clientMoney.total > 0n
                      ? fill(h.hubToReceive, { amount: fmt(clientMoney.total) })
                      : fill(h.hubOpen, {
                          n: clients.clients.filter((c) => c.stage !== 'lost').length,
                        }),
                  onPress: go('company-clients'),
                },
                {
                  name: h.fuTitle,
                  icon: 'checkbox-outline',
                  sub: due ? fill(h.hubDue, { n: due }) : h.hubNothing,
                  onPress: go('company-followups'),
                },
              ]
            : []),
          ...(complaints.show
            ? [
                {
                  name: t.companyTickets.title,
                  icon: 'chatbubbles-outline',
                  badge: complaints.escalated ? { n: complaints.escalated, red: true } : undefined,
                  sub: complaints.escalated
                    ? fill(t.companyTickets.hubOverdue, { n: complaints.escalated })
                    : complaints.open
                      ? fill(t.companyTickets.hubOpen, { n: complaints.open })
                      : t.companyTickets.hubNone,
                  onPress: go('company-tickets'),
                },
              ]
            : []),
          ...(view.isAdmin
            ? [
                {
                  name: t.companyDocs.title,
                  icon: 'document-text-outline',
                  sub:
                    unpaid.count + unpaid.openEstimates
                      ? fill(h.hubOpen, { n: unpaid.count + unpaid.openEstimates })
                      : undefined,
                  onPress: go('company-bills'),
                },
              ]
            : []),
        ],
      },
      {
        label: h.hubMoneyOut,
        sub: h.hubOutSub,
        color: 'coral',
        tiles: [
          ...(vendors.canManage
            ? [
                {
                  name: t.companyVendors.title,
                  icon: 'storefront-outline',
                  sub: owed > 0n ? fill(h.hubToPay, { amount: fmt(owed) }) : undefined,
                  onPress: go('company-vendors'),
                },
              ]
            : []),
          ...(view.isAdmin
            ? [
                {
                  name: t.company.barPending,
                  icon: 'document-attach-outline',
                  badge: pending ? { n: pending, red: true } : undefined,
                  sub: pending ? fill(h.hubToApprove, { n: pending }) : undefined,
                  onPress: go('company-pending'),
                },
                {
                  name: t.company.payWages,
                  icon: 'cash-outline',
                  onPress: go('company-wages'),
                },
              ]
            : []),
        ],
      },
      {
        label: h.hubTeam,
        sub: h.hubTeamSub,
        color: 'purple',
        tiles: [
          {
            name: t.calendar.title,
            icon: 'calendar-number-outline',
            onPress: go('company-calendar'),
          },
          ...(view.isOwner
            ? [
                {
                  name: t.company.departments,
                  icon: 'layers-outline',
                  onPress: go('company-departments'),
                },
              ]
            : []),
        ],
      },
      {
        label: h.hubBooks,
        sub: h.hubBooksSub,
        color: 'blue',
        tiles: [
          {
            name: t.company.moreStatements,
            icon: 'stats-chart-outline',
            sub: h.hubFiles,
            onPress: () => router.push(`/group/${groupId}/export`),
          },
          { name: t.companyFiles.title, icon: 'folder-outline', onPress: go('company-files') },
          ...(vendors.canManage
            ? [
                {
                  name: t.companyDetails.title,
                  icon: 'business-outline',
                  onPress: go('company-details'),
                },
              ]
            : []),
          ...(view.isOwner
            ? [
                {
                  name: t.company.moreBudgets,
                  icon: 'pie-chart-outline',
                  onPress: go('company-budgets'),
                },
                {
                  name: t.companyStorage.title,
                  icon: 'cloud-outline',
                  onPress: go('company-storage'),
                },
              ]
            : []),
        ],
      },
    ] as Group[]
  ).filter((g) => g.tiles.length > 0);
  const shown = filterMoreGroups(groups, query);

  return (
    // The bar's More tab wears the Overview's dashboard: the search rides on the photo.
    <SectionShell
      groupId={groupId}
      view={view}
      tab
      title={t.company.barMore}
      icon="ellipsis-horizontal-circle"
      card={() => (
        <ActionSearch value={query} onChange={setQuery} placeholder={t.allActions.search} />
      )}
    >
      <View style={{ gap: theme.spacing.md }}>
        {shown.length === 0 ? (
          <Text tone="muted" style={{ textAlign: 'center', paddingVertical: theme.spacing.lg }}>
            {t.allActions.noMatch}
          </Text>
        ) : null}
        {shown.map((g) => (
          <View key={g.label} style={{ gap: GAP }}>
            <SectionHeader
              title={g.label}
              trailing={
                <Text variant="caption" tone="muted" numberOfLines={2} style={{ flexShrink: 1 }}>
                  {g.sub}
                </Text>
              }
            />
            <ActionGrid>
              {g.tiles.map((tile) => (
                <ActionTileButton
                  key={tile.name}
                  width={tileW}
                  label={tile.name}
                  accessibilityLabel={[tile.name, tile.sub].filter(Boolean).join(', ')}
                  icon={tile.icon}
                  color={g.color}
                  badge={tile.badge}
                  onPress={tile.onPress}
                />
              ))}
            </ActionGrid>
          </View>
        ))}
      </View>
    </SectionShell>
  );
}
