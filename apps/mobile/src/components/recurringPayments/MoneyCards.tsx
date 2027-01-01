/** Home's Loans and Investments cards: the same card as Recurring payments, over their own lists. */

import { usePersonalLedger } from '@/data/personal';
import { usePersonalWealth } from '@/data/personalWealth';
import { deviceCountry, fill, useStrings } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { router } from '@/lib/navigation';
import { openPlanning, planningHref } from '@/lib/openPlanning';
import { LENDERS, loanMark, platformNamed, PLATFORMS } from '@/lib/recurringPayments/lenders';
import { offeredIn, type Choice, type ServiceMark } from '@/lib/recurringPayments/marks';
import { spaceParams } from '@/lib/rentalScope';
import { INVESTMENT_ICON } from '@/lib/wizardIcons';

import { HOME_MARK, HomeLinkCard } from './HomeLinkCard';
import { ServiceLogo } from './ServiceLogo';

const drawn = (key: string, mark: ServiceMark) => ({
  key,
  node: <ServiceLogo mark={mark} size={HOME_MARK} />,
});

/** Two companies from this country and a plain icon, for a card with nothing in it yet. */
function samples(brands: readonly Choice[], country: string | null, icon: string) {
  const local = brands.filter((b) => b.only && offeredIn(b, country));
  const shown = (local.length > 1 ? local : brands.filter((b) => offeredIn(b, country))).slice(
    0,
    2,
  );
  return [...shown.map((b) => drawn(b.id, b.mark)), drawn('icon', { kind: 'icon', icon })];
}

export function LoansCard({ space }: { space?: string }) {
  const { t } = useStrings();
  const { profile } = useAuth();
  const { loans } = usePersonalLedger(space);
  const r = t.recurringPay;
  const active = loans.filter((loan) => loan.status === 'active');
  const first = active[0];
  const country = profile?.country_code ?? deviceCountry();
  const nameOf = (loan: (typeof loans)[number]): string =>
    loan.counterpart.trim() ||
    (loan.direction === 'borrowed' ? t.personal.borrowed : t.personal.lent);
  return (
    <HomeLinkCard
      testID="home-loans-card"
      title={r.loans.title}
      marks={
        first
          ? active
              .slice(0, 3)
              .map((loan) =>
                drawn(loan.id, loanMark(loan) ?? { kind: 'icon', icon: 'cash-outline' }),
              )
          : samples(LENDERS, country, 'home-outline')
      }
      line={
        !first
          ? r.loans.card
          : active.length === 1
            ? nameOf(first)
            : fill(r.andMore, { name: nameOf(first), n: String(active.length - 1) })
      }
      onPress={() => {
        // Closed loans still have a list worth opening; only an empty one starts at the picker.
        if (loans.length === 0)
          router.push({ pathname: '/loans/pick', params: spaceParams(space) });
        else if (space) router.push(planningHref('loans', { space }));
        else openPlanning('loans');
      }}
    />
  );
}

export function InvestmentsCard({ space }: { space?: string }) {
  const { t } = useStrings();
  const { profile } = useAuth();
  const { investments } = usePersonalWealth(space);
  const r = t.recurringPay;
  const active = investments.filter((i) => i.status === 'active');
  const first = active[0];
  const country = profile?.country_code ?? deviceCountry();
  return (
    <HomeLinkCard
      testID="home-investments-card"
      title={r.investments.title}
      marks={
        first
          ? active
              .slice(0, 3)
              .map((i) =>
                drawn(
                  i.id,
                  platformNamed(i.name)?.mark ?? { kind: 'icon', icon: INVESTMENT_ICON[i.type] },
                ),
              )
          : samples(PLATFORMS, country, INVESTMENT_ICON.metals)
      }
      line={
        !first
          ? r.investments.card
          : active.length === 1
            ? first.name
            : fill(r.andMore, { name: first.name, n: String(active.length - 1) })
      }
      onPress={() =>
        router.push({
          pathname: investments.length === 0 ? '/investments/pick' : '/investments',
          params: spaceParams(space),
        })
      }
    />
  );
}
