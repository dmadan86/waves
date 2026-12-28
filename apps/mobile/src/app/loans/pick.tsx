/** "What are you paying back?": the kind of loan or who it is with, then the loan form. */

import { useLocalSearchParams } from 'expo-router';

import { PersonalGuard } from '@/components/PersonalGuard';
import { PickerList } from '@/components/recurringPayments/PickerList';
import { useSpaceName } from '@/data/personalWealth';
import { useStrings } from '@/i18n';
import { router } from '@/lib/navigation';
import { planningHref } from '@/lib/openPlanning';
import { LENDERS, LOAN_CHOICES } from '@/lib/recurringPayments/lenders';
import { spaceParams } from '@/lib/rentalScope';

function LoanPickerBody() {
  const { t } = useStrings();
  const r = t.recurringPay.loans;
  const { space } = useLocalSearchParams<{ space?: string }>();
  // The form is a sheet on the Loans screen, so land there with it open.
  const start = (params: Record<string, string>): void =>
    router.dismissTo(
      planningHref('loans', { ...spaceParams(space), pick: String(Date.now()), ...params }),
    );
  return (
    <PickerList
      title={r.question}
      subtitle={useSpaceName(space)}
      search={r.search}
      labels={r.kinds}
      sections={[
        {
          key: 'kinds',
          title: r.kindsTitle,
          choices: LOAN_CHOICES,
          onPick: ({ id }) => start(id === 'friend' ? { friend: '1' } : { loanType: id }),
        },
        {
          key: 'lenders',
          title: r.brandsTitle,
          choices: LENDERS,
          onPick: ({ name }) => start({ lender: name ?? '' }),
        },
      ]}
      onAddOwn={() => start({})}
    />
  );
}

export default function LoanPickerScreen() {
  return (
    <PersonalGuard>
      <LoanPickerBody />
    </PersonalGuard>
  );
}
