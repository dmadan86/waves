/**
 * The header and the Recurring | Budgets | Loans switch shared by the three
 * Planning screens, so they read as one set. Switching uses `replace`: the three
 * are siblings, so Back leaves Planning instead of walking through every tab.
 */

import { useEffect, useMemo, useState, type ReactNode } from 'react';

import { PersonalPlanCards } from '@/components/PersonalPlanCards';
import { todayIso, usePersonalLedger } from '@/data/personal';
import { useViewerId } from '@/lib/auth';
import { useDefaultCurrency } from '@/lib/currency';
import { SegmentedPills } from '@/components/standard';
import { PersonalTabScreen } from '@/components/personal/PersonalTabScreen';
import { useStrings } from '@/i18n';
import { router } from '@/lib/navigation';
import { PLANNING_ROUTE, type PlanningSegment } from '@/lib/openPlanning';

type Tab = PlanningSegment;

/**
 * The tab shown last. Each tab is its own route, so the switch is rebuilt on
 * every change; its pill starts here and slides to the new tab.
 */
let lastShown: Tab | null = null;

/** The three siblings are the Planning tab, however they were opened: the Personal tab header, never a back button. */
/**
 * The Planning tab root, whichever of the three it shows: Personal Home's dashboard (like every
 * Personal bar tab), the Recurring | Budgets | Loans switch riding on its photo, the tab's add
 * button in the header row, and `children` scrolling underneath.
 */
export function PlanningScreen({
  value,
  addLabel,
  onAdd,
  overlays,
  children,
}: {
  value: Tab;
  addLabel?: string;
  onAdd?: () => void;
  /** Sheets and menus, drawn over the screen outside the scroll. */
  overlays?: ReactNode;
  children?: ReactNode;
}) {
  const { t } = useStrings();
  return (
    <PersonalTabScreen
      title={t.personalHome.navPlanning}
      icon="calendar"
      actions={
        onAdd
          ? [{ key: 'add', icon: 'add', label: addLabel ?? t.personal.add, onPress: onAdd }]
          : []
      }
      card={() => <PlanningTabs value={value} />}
      overlays={overlays}
    >
      {children}
    </PersonalTabScreen>
  );
}

export function PlanningTabs({ value }: { value: Tab }) {
  const { t } = useStrings();
  const { txns, recurrings, budgets } = usePersonalLedger();
  const viewerId = useViewerId();
  const currency = useDefaultCurrency();
  const [today] = useState(() => todayIso());
  const [from] = useState<Tab>(() => lastShown ?? value);
  useEffect(() => {
    lastShown = value;
  }, [value]);
  const plan = useMemo(
    () => ({ txns, recurrings, budgets, currency, today }),
    [txns, recurrings, budgets, currency, today],
  );
  return (
    <>
      <SegmentedPills
        filled
        from={from}
        options={[
          { value: 'recurring', label: t.personal.recurring, icon: 'sync-outline' },
          { value: 'budgets', label: t.personal.budgets, icon: 'pie-chart-outline' },
          { value: 'loans', label: t.personal.loans, icon: 'layers-outline' },
        ]}
        value={value}
        onChange={(key) => {
          if (key !== value) router.replace(PLANNING_ROUTE[key]);
        }}
      />
      <PersonalPlanCards only="tip" plan={plan} ownerId={viewerId} hidden={false} />
    </>
  );
}
