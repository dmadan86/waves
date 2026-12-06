/**
 * The platform date picker for a form row, opened by the row and closed again.
 * Android's dialog dismisses itself; iOS's wheel stays on screen, so it gets a
 * Done button. One block, so no form can leave the wheel open.
 */

import DateTimePicker from '@react-native-community/datetimepicker';
import { Platform } from 'react-native';

import { Button } from '@waves/ui';

import { localIsoDate } from '@/data/personal';
import { useStrings } from '@/i18n';
import { dateFrom } from '@/lib/expenseDay';

export function DatePickerBlock({
  open,
  value,
  onChange,
  onClose,
}: {
  open: boolean;
  /** YYYY-MM-DD. */
  value: string;
  onChange: (iso: string) => void;
  onClose: () => void;
}): React.JSX.Element | null {
  const { t } = useStrings();
  if (!open) return null;
  return (
    <>
      <DateTimePicker
        value={dateFrom(value)}
        mode="date"
        onChange={(event, picked) => {
          if (Platform.OS !== 'ios') onClose();
          if (event.type === 'set' && picked) onChange(localIsoDate(picked));
        }}
      />
      {Platform.OS === 'ios' ? (
        <Button variant="secondary" label={t.common.done} onPress={onClose} />
      ) : null}
    </>
  );
}
