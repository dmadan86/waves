import { useState } from 'react';
import { currencySymbol } from '@waves/core';

import { FieldLabel, SelectField } from '@/components/company/EntryForm';
import { CurrencySheet } from '@/components/expense/CurrencySheet';
import { useStrings } from '@/i18n';

/** The add screens' currency row: label, the current currency, and the shared picker sheet. */
export function CurrencyPickField({
  value,
  onPick,
}: {
  value: string;
  onPick: (code: string) => void;
}): React.JSX.Element {
  const { t, locale } = useStrings();
  const [open, setOpen] = useState(false);
  const label = t.captures.currencyPickerTitle;
  return (
    <>
      <FieldLabel>{label}</FieldLabel>
      <SelectField
        label={label}
        icon="cash-outline"
        text={`${value} (${currencySymbol(value, locale)})`}
        onPress={() => setOpen(true)}
      />
      {open ? (
        <CurrencySheet
          value={value}
          onPick={(code) => {
            onPick(code);
            setOpen(false);
          }}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
