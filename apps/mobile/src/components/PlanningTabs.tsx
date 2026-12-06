/**
 * The header and the Recurring | Budgets | Loans switch shared by the three
 * Planning screens, so they read as one set. Switching uses `replace`: the three
 * are siblings, so Back leaves Planning instead of walking through every tab.
 */

import { useMemo, useState } from 'react';

import { PersonalPlanCards } from '@/components/PersonalPlanCards';
import { todayIso, usePersonalLedger } from '@/data/personal';
import { useViewerId } from '@/lib/auth';
import { useDefaultCurrency } from '@/lib/currency';
import { CalmIconButton } from '@/components/calm/CalmHeader';
import { SegmentedPills } from '@/components/standard';
import { PersonalTabHeader } from '@/components/personal/PersonalTabHeader';
import { useStrings } from '@/i18n';
import { router } from '@/lib/navigation';
import { PLANNING_ROUTE, type PlanningSegment } from '@/lib/openPlanning';

type Tab = PlanningSegment;

/** The three siblings are the Planning tab, however they were opened: the Personal tab header, never a back button. */
export function PlanningHeader({ addLabel, onAdd }: { addLabel?: string; onAdd?: () => void }) {
  const { t } = useStrings();
  return (
    <PersonalTabHeader
      title={t.personalHome.navPlanning}
      actions={
        onAdd ? <CalmIconButton icon="add" label={addLabel ?? ''} onPress={onAdd} /> : undefined
      }
    />
  );
}

export function PlanningTabs({ value }: { value: Tab }) {
  const { t } = useStrings();
  const { txns, recurrings, budgets } = usePersonalLedger();
  const viewerId = useViewerId();
  const currency = useDefaultCurrency();
  const [today] = useState(() => todayIso());
  const plan = useMemo(
    () => ({ txns, recurrings, budgets, currency, today }),
    [txns, recurrings, budgets, currency, today],
  );
  return (
    <>
      <SegmentedPills
        filled
        options={[
          { value: 'recurring', label: t.personal.recurring },
          { value: 'budgets', label: t.personal.budgets },
          { value: 'loans', label: t.personal.loans },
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
