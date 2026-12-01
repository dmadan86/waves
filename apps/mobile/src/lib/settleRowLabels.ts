import { format, money, type CurrencyCode } from '@waves/core';

/** Where a row sits in a flat list that draws its own slice of the card (ListItem `position`). */
export function rowPosition(first: boolean, last: boolean): 'first' | 'middle' | 'last' | 'only' {
  return first && last ? 'only' : first ? 'first' : last ? 'last' : 'middle';
}

/** What a screen reader hears for a proposed payment: the sentence, then the amount in words. */
export function transferLabel(
  sentence: string,
  amount: bigint,
  currency: string,
  locale: string,
): string {
  return `${sentence}. ${format(money(amount, currency as CurrencyCode), { locale })}`;
}

/**
 * The label of a "who paid whom" row. A row that opens something is one button ("who. amount");
 * a read-only row also says its date.
 */
export function otherRowLabel(opts: {
  who: string;
  amount: bigint;
  currency: string;
  locale: string;
  dateText: string | null;
  pressable: boolean;
}): string {
  const amountText = format(money(opts.amount, opts.currency as CurrencyCode), {
    locale: opts.locale,
  });
  return opts.pressable || !opts.dateText
    ? `${opts.who}. ${amountText}`
    : `${opts.who}. ${amountText}. ${opts.dateText}`;
}
