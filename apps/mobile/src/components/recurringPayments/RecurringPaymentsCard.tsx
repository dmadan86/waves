/**
 * Home's "Recurring payments" card, in Personal and in a Family or Couple space. Before anything
 * repeats it shows three well-known services and opens the picker; after that it wears the marks
 * of what the person really pays for, says what is next, and opens the list.
 */

import { deviceCountry, fill, useStrings } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { showDate } from '@/lib/expenseDay';
import { router } from '@/lib/navigation';
import { openPlanning } from '@/lib/openPlanning';
import { popularServices } from '@/lib/recurringPayments/catalog';
import type { RepeatingPayment } from '@/lib/recurringPayments/summary';
import { spaceParams } from '@/lib/rentalScope';

import { HOME_MARK, HomeLinkCard } from './HomeLinkCard';
import { PaymentMark } from './PaymentMark';
import { ServiceLogo } from './ServiceLogo';

export function RecurringPaymentsCard({
  payments,
  hasSaved,
  today,
  space,
}: {
  /** Active payments, soonest first. */
  payments: readonly RepeatingPayment[];
  /** Any saved payment, paused ones included: the card then opens the list, to resume them. */
  hasSaved: boolean;
  today: string;
  /** The group's id in a shared space; absent in Personal. */
  space?: string;
}) {
  const { t, locale } = useStrings();
  const { profile } = useAuth();
  const r = t.recurringPay;
  const next = payments[0];
  const nameOf = (p: RepeatingPayment): string =>
    p.name ?? t.categories[p.category as keyof typeof t.categories] ?? t.personal.expense;

  const marks = next
    ? payments.slice(0, 3).map((p) => ({
        key: p.id,
        node: (
          <PaymentMark
            category={p.category ?? 'other'}
            name={p.name}
            size={HOME_MARK}
            shape="square"
          />
        ),
      }))
    : popularServices(profile?.country_code ?? deviceCountry())
        .slice(0, 3)
        .map((s) => ({ key: s.id, node: <ServiceLogo mark={s.mark} size={HOME_MARK} /> }));
  const line = !next
    ? space
      ? r.cardPosts
      : r.cardAsk
    : next.nextDate <= today
      ? fill(r.cardDue, { name: nameOf(next) })
      : fill(r.cardNext, { name: nameOf(next), date: showDate(next.nextDate, locale) });

  const open = (): void => {
    if (!hasSaved) router.push({ pathname: '/recurring-payments', params: spaceParams(space) });
    else if (space) router.push({ pathname: '/group/[id]/recurring', params: { id: space } });
    else openPlanning('recurring');
  };

  return (
    <HomeLinkCard
      testID="home-recurring-card"
      marks={marks}
      title={r.title}
      line={line}
      onPress={open}
    />
  );
}
