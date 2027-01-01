/** Shared by the picker's two pages: which space it adds to, what is already there, where a tap goes. */

import { useMemo } from 'react';
import { useLocalSearchParams } from 'expo-router';

import { useGroupRecurring } from '@/data/groupRecurring';
import { usePersonalLedger } from '@/data/personal';
import { useSpaceName } from '@/data/personalWealth';
import { deviceCountry, useStrings } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { router } from '@/lib/navigation';
import { openPlanning } from '@/lib/openPlanning';
import { serviceNamed, type Service } from '@/lib/recurringPayments/catalog';
import { choiceLabel } from '@/lib/recurringPayments/marks';
import {
  hasPersonalPayments,
  personalPayments,
  spacePayments,
} from '@/lib/recurringPayments/summary';

export function useServicePicker() {
  const { t } = useStrings();
  const { space } = useLocalSearchParams<{ space?: string }>();
  const { profile } = useAuth();
  const { recurrings } = usePersonalLedger();
  const { rules } = useGroupRecurring(space ?? '');
  const labels = t.recurringPay.services;
  const payments = useMemo(
    () => (space ? spacePayments(rules) : personalPayments(recurrings)),
    [space, rules, recurrings],
  );
  const added = useMemo(
    () => new Set(payments.flatMap((p) => serviceNamed(p.name, labels)?.id ?? [])),
    [payments, labels],
  );

  /** Open the form for one service, or an empty one. Saving comes back here, with it ticked. */
  const add = (service: Service | null): void => {
    const start: Record<string, string> = service
      ? { category: service.category, frequency: service.frequency }
      : {};
    const name = service ? choiceLabel(service, labels) : null;
    if (space)
      router.push({
        pathname: '/group/[id]/recurring-edit',
        params: { id: space, create: '1', ...start, ...(name ? { name } : {}) },
      });
    else
      router.push({
        pathname: '/personal/entry',
        params: {
          kind: 'expense',
          repeats: '1',
          addRecurring: '1',
          ...start,
          ...(name ? { note: name } : {}),
        },
      });
  };
  const viewAdded = (): void => {
    if (space) router.push({ pathname: '/group/[id]/recurring', params: { id: space } });
    else openPlanning('recurring');
  };

  return {
    space,
    spaceName: useSpaceName(space),
    country: profile?.country_code ?? deviceCountry(),
    labels,
    added,
    hasPayments: space ? rules.length > 0 : hasPersonalPayments(recurrings),
    add,
    viewAdded,
  };
}
