/**
 * The owner's hero on the company dashboard, in Home's card: payments due as the headline,
 * then paid this month, advances out and open tasks (each opens its list), and the money
 * actions along the foot. The eye is Home's own, so one tap hides money on every dashboard.
 * Waves records money; it never moves it.
 */
import type { RefObject } from 'react';
import type { View } from 'react-native';

import { useOverviewHome } from '@/components/company/dashboard/OverviewHome';
import { useMoney } from '@/components/company/dashboard/parts';
import { DashboardActions } from '@/components/dashboard/DashboardActions';
import { DashboardStats } from '@/components/dashboard/DashboardStats';
import { HomeBalanceCard } from '@/components/home/ScenicBalanceCard';
import { useStrings } from '@/i18n';
import { useBalanceHidden } from '@/lib/balanceHidden';
import { router } from '@/lib/navigation';

export function OwnerHero({
  groupId,
  blurTarget,
}: {
  groupId: string;
  blurTarget: RefObject<View | null>;
}) {
  const { t, locale } = useStrings();
  const { view, o, facts, toVendors } = useOverviewHome(groupId);
  const fmt = useMoney(o.currency);
  const { hidden, ready, toggle } = useBalanceHidden();
  const m = o.money;
  const loading = !o.ready || !m;
  const go = (screen: string) => () => router.push(`/group/${groupId}/${screen}`);
  const c = t.company;
  return (
    <HomeBalanceCard
      net={0n}
      owed={0n}
      owing={0n}
      owedGroups={0}
      owingGroups={0}
      label={c.ovTilePayments}
      amountText={m ? fmt(m.owes + toVendors) : ''}
      currency={o.currency}
      locale={locale}
      hidden={hidden || !ready}
      onToggleHide={toggle}
      settling={false}
      loading={loading || !ready}
      blurTarget={blurTarget}
      sides={
        <DashboardStats
          hidden={hidden || !ready}
          loading={loading}
          items={[
            {
              key: 'paid',
              icon: 'cash-outline',
              tone: 'positive',
              label: c.ovPaidMonth,
              value: m ? fmt(m.paidMonth) : '',
              onPress: go('company-payments'),
            },
            {
              key: 'advances',
              icon: 'time-outline',
              tone: 'warning',
              label: c.ovTileAdvances,
              value: m ? fmt(m.advances) : '',
              onPress: go('company-people?filter=advance'),
            },
            {
              key: 'tasks',
              icon: 'checkbox-outline',
              tone: 'brand',
              label: c.ovTileTasks,
              value: String(facts.open),
              notMoney: true,
              onPress: go('company-work'),
            },
          ]}
        />
      }
      footer={
        // A suspended company records nothing new.
        view.suspended ? undefined : (
          <DashboardActions
            items={[
              {
                key: 'bill',
                label: c.ovAddBill,
                icon: 'document-attach-outline',
                onPress: go('company-vendors'),
              },
              {
                key: 'invoice',
                label: c.ovCreateInvoice,
                icon: 'document-text-outline',
                onPress: go('company-bill-form?type=bill'),
              },
              {
                key: 'task',
                label: c.qaAddTask,
                icon: 'checkbox-outline',
                onPress: go('company-work'),
              },
              {
                key: 'wages',
                label: c.payWages,
                icon: 'card-outline',
                primary: true,
                onPress: go('company-wages'),
              },
            ]}
          />
        )
      }
    />
  );
}
