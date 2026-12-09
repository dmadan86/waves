/**
 * The header and the Recurring | Budgets | Loans switch shared by the three
 * Planning screens, so they read as one set. Switching uses `replace`: the three
 * are siblings, so Back leaves Planning instead of walking through every tab.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useMemo, useState } from 'react';
import { Pressable } from 'react-native';

import { iconSize, useTheme } from '@waves/ui';

import { PersonalPlanCards } from '@/components/PersonalPlanCards';
import { todayIso, usePersonalLedger } from '@/data/personal';
import { useViewerId } from '@/lib/auth';
import { useDefaultCurrency } from '@/lib/currency';
import { SegmentedPills } from '@/components/standard';
import { PersonalTabHeader } from '@/components/personal/PersonalTabHeader';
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
export function PlanningHeader({ addLabel, onAdd }: { addLabel?: string; onAdd?: () => void }) {
  const { t } = useStrings();
  const theme = useTheme();
  return (
    <PersonalTabHeader
      title={t.personalHome.navPlanning}
      subtitle={t.planMonth.subtitle}
      actions={
        onAdd ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={addLabel ?? ''}
            onPress={onAdd}
            hitSlop={4}
            style={({ pressed }) => ({
              width: 40,
              height: 40,
              borderRadius: 20,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: theme.color.brand,
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <Ionicons name="add" size={iconSize.lg} color={theme.color.onBrand} />
          </Pressable>
        ) : undefined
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
