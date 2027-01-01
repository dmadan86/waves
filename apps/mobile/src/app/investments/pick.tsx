/** "Where do you invest?": the kind of investment or the company holding it, then the form. */

import { useLocalSearchParams } from 'expo-router';

import { INVESTMENT_TYPES } from '@waves/core';

import { PersonalGuard } from '@/components/PersonalGuard';
import { PickerList } from '@/components/recurringPayments/PickerList';
import { useSpaceName } from '@/data/personalWealth';
import { useStrings } from '@/i18n';
import { router } from '@/lib/navigation';
import { PLATFORMS } from '@/lib/recurringPayments/lenders';
import { iconChoice } from '@/lib/recurringPayments/marks';
import { spaceParams } from '@/lib/rentalScope';
import { INVESTMENT_ICON } from '@/lib/wizardIcons';

const KINDS = INVESTMENT_TYPES.map((type) => iconChoice(type, INVESTMENT_ICON[type]));

function InvestmentPickerBody() {
  const { t } = useStrings();
  const r = t.recurringPay.investments;
  const { space } = useLocalSearchParams<{ space?: string }>();
  const start = (params: Record<string, string>): void =>
    router.push({ pathname: '/investments/add', params: { ...spaceParams(space), ...params } });
  return (
    <PickerList
      title={r.question}
      subtitle={useSpaceName(space)}
      search={r.search}
      labels={t.wealth.types}
      sections={[
        {
          key: 'kinds',
          title: r.kindsTitle,
          choices: KINDS,
          onPick: ({ id }) => start({ type: id }),
        },
        {
          key: 'platforms',
          title: r.brandsTitle,
          choices: PLATFORMS,
          onPick: ({ id, name }) =>
            start({
              type: PLATFORMS.find((p) => p.id === id)?.type ?? 'other',
              name: name ?? '',
            }),
        },
      ]}
      onAddOwn={() => start({ type: 'other' })}
    />
  );
}

export default function InvestmentPickerScreen() {
  return (
    <PersonalGuard>
      <InvestmentPickerBody />
    </PersonalGuard>
  );
}
