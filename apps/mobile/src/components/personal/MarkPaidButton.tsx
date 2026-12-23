/** Inline "Mark paid" for one occurrence of a recurring rule (Recurring and Upcoming rows). */

import { stepOccurrence, type PersonalRecurring } from '@waves/core';
import { Button } from '@waves/ui';

import { ListPill } from '@/components/standard';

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
  compact = false,
  full = false,
  variant = 'primary',
}: {
  rule: PersonalRecurring;
  date: string;
  today: string;
  onPosted?: () => void;
  /** The small row pill instead of the full button (a row where width is tight). */
  compact?: boolean;
  /** The primary full-width button (the bill card). */
  full?: boolean;
  variant?: 'primary' | 'secondary';
}) {
  const { t, locale } = useStrings();
  const toast = useToast();
  const { post, isPending } = usePostRecurring();
  const income = rule.txnKind === 'income';
  const label = income ? t.personal.postNow : t.personalHome.markPaid;
  const onPress = () => {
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
  };
  return compact ? (
    <ListPill label={label} disabled={isPending} onPress={onPress} />
  ) : full ? (
    <Button variant={variant} label={label} fullWidth disabled={isPending} onPress={onPress} />
  ) : (
    <Button size="sm" variant="secondary" label={label} disabled={isPending} onPress={onPress} />
  );
}
