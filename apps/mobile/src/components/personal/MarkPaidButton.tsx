/** Inline "Mark paid" for one occurrence of a recurring rule (Recurring and Upcoming rows). */

import { stepOccurrence, type PersonalRecurring } from '@waves/core';
import { Button } from '@waves/ui';

import { usePostRecurring } from '@/data/postRecurring';
import { fill, useStrings } from '@/i18n';
import { friendlyError } from '@/lib/errors';
import { nextDateLabel } from '@/lib/recurringList';
import { useToast } from '@/lib/toast';

export function MarkPaidButton({
  rule,
  date,
  today,
  onPosted,
}: {
  rule: PersonalRecurring;
  date: string;
  today: string;
  onPosted?: () => void;
}) {
  const { t, locale } = useStrings();
  const toast = useToast();
  const { post, isPending } = usePostRecurring();
  const income = rule.txnKind === 'income';
  return (
    <Button
      size="sm"
      variant="secondary"
      label={income ? t.personal.postNow : t.personalHome.markPaid}
      disabled={isPending}
      onPress={() => {
        onPosted?.();
        void post(rule, date).then(
          () =>
            toast.show(
              fill(t.personal.markedDone, {
                date: nextDateLabel(stepOccurrence(rule, date), locale, today),
              }),
            ),
          (caught) =>
            toast.show(friendlyError(caught, t.couldNotSave, 'recurring.markPaid'), 'negative'),
        );
      }}
    />
  );
}
