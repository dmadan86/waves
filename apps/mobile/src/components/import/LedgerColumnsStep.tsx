/**
 * The column step of a spreadsheet import: which column is the date, the
 * amount, the category, the note…, each one a row that opens a short list of
 * the file's columns (with a sample value, so "Column 4" means something), and
 * under them the first rows exactly as they will import.
 *
 * Everything is worked out before the person sees it (core's
 * `detectLedgerMapping`); this only lets them correct it. Nothing here reads
 * the whole file: the preview is the first rows, the date question is asked
 * only when the dates alone could go either way.
 */

import { useMemo, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { FlashList, type ListRenderItemInfo } from '@shopify/flash-list';
import { Pressable, View } from 'react-native';

import {
  format,
  ledgerCellText,
  ledgerDateOrder,
  ledgerMappingGaps,
  money,
  previewLedgerRows,
  type CurrencyCode,
  type ImportDateOrder,
  type LedgerCell,
  type LedgerMapping,
  type LedgerPreviewRow,
  type LedgerSign,
} from '@waves/core';
import { Button, Callout, ChipRow, directionalIcon, iconSize, Text, useTheme } from '@waves/ui';

import { CurrencySheet } from '@/components/expense/CurrencySheet';
import { ChoiceRow, SheetOverlay } from '@/components/expense/SheetOverlay';
import { SectionHeader } from '@/components/standard';
import { fill, useStrings } from '@/i18n';

/** A field that holds one column (or none). */
type SingleField =
  | 'date'
  | 'amount'
  | 'debit'
  | 'credit'
  | 'type'
  | 'category'
  | 'subcategory'
  | 'account'
  | 'currency';

type Picking = SingleField | 'notes' | 'fixedCurrency' | null;

type Item =
  | { readonly kind: 'intro'; readonly key: string }
  | { readonly kind: 'notice'; readonly key: string; readonly text: string }
  | { readonly kind: 'field'; readonly key: string; readonly field: SingleField | 'notes' }
  | { readonly kind: 'fixedCurrency'; readonly key: string }
  | { readonly kind: 'layout'; readonly key: string }
  | { readonly kind: 'sign'; readonly key: string }
  | { readonly kind: 'dates'; readonly key: string; readonly ask: boolean }
  | { readonly kind: 'header'; readonly key: string; readonly title: string }
  | { readonly kind: 'preview'; readonly key: string; readonly row: LedgerPreviewRow }
  | { readonly kind: 'empty'; readonly key: string };

const SAMPLE_ROWS = 30;

export interface LedgerColumnsStepProps {
  readonly rows: readonly (readonly LedgerCell[])[];
  readonly headers: readonly string[];
  readonly mapping: LedgerMapping;
  readonly onChange: (mapping: LedgerMapping) => void;
  readonly onContinue: () => void;
  /** "Looks like a Wallet export", "The columns you chose last time", or null. */
  readonly notice: string | null;
  /** The person's own currency: what amounts are in when nothing says otherwise. */
  readonly fallbackCurrency: CurrencyCode;
  readonly idSeed: string;
  readonly country: string | null;
  readonly today: string;
  readonly clearance: number;
}

export function LedgerColumnsStep({
  rows,
  headers,
  mapping,
  onChange,
  onContinue,
  notice,
  fallbackCurrency,
  idSeed,
  country,
  today,
  clearance,
}: LedgerColumnsStepProps): React.JSX.Element {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const s = t.ledgerImport.columns;
  const [picking, setPicking] = useState<Picking>(null);

  const twoColumns = mapping.amount === null && (mapping.debit !== null || mapping.credit !== null);
  const gaps = ledgerMappingGaps(mapping);

  /** One label per column: its header, or "Column n", plus a sample value. */
  const columns = useMemo(() => {
    const from = mapping.headerRow + 1;
    return headers.map((header, index) => {
      let sample = '';
      for (let r = from; r < rows.length && r < from + SAMPLE_ROWS && sample === ''; r += 1) {
        sample = ledgerCellText(rows[r]![index]);
      }
      return {
        index,
        label: header.trim() || fill(s.column, { n: index + 1 }),
        sample: sample.length > 40 ? `${sample.slice(0, 39)}…` : sample,
      };
    });
  }, [headers, rows, mapping.headerRow, s.column]);

  const dateOrder = useMemo(
    () => ledgerDateOrder(rows, { ...mapping, dateOrder: null }, { country, today }),
    // Only the date column and header row change the answer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, mapping.date, mapping.headerRow, country, today],
  );

  const preview = useMemo(
    () => previewLedgerRows(rows, mapping, { fallbackCurrency, idSeed, country, today }, 8).rows,
    [rows, mapping, fallbackCurrency, idSeed, country, today],
  );

  const columnName = (index: number | null): string =>
    index === null ? s.none : (columns[index]?.label ?? s.none);

  const fieldLabel: Record<SingleField | 'notes', string> = {
    date: s.date,
    amount: s.amount,
    debit: s.debit,
    credit: s.credit,
    type: s.type,
    category: s.category,
    subcategory: s.subcategory,
    account: s.account,
    currency: s.currencyColumn,
    notes: s.notes,
  };

  const items = useMemo((): Item[] => {
    const out: Item[] = [{ kind: 'intro', key: 'intro' }];
    if (notice) out.push({ kind: 'notice', key: 'notice', text: notice });
    out.push({ kind: 'field', key: 'f:date', field: 'date' });
    if (dateOrder.ambiguous || mapping.dateOrder !== null) {
      out.push({ kind: 'dates', key: 'dates', ask: dateOrder.ambiguous });
    }
    out.push({ kind: 'layout', key: 'layout' });
    if (twoColumns) {
      out.push({ kind: 'field', key: 'f:debit', field: 'debit' });
      out.push({ kind: 'field', key: 'f:credit', field: 'credit' });
    } else {
      out.push({ kind: 'field', key: 'f:amount', field: 'amount' });
      out.push({ kind: 'field', key: 'f:type', field: 'type' });
      out.push({ kind: 'sign', key: 'sign' });
    }
    out.push({ kind: 'field', key: 'f:category', field: 'category' });
    out.push({ kind: 'field', key: 'f:subcategory', field: 'subcategory' });
    out.push({ kind: 'field', key: 'f:notes', field: 'notes' });
    out.push({ kind: 'field', key: 'f:account', field: 'account' });
    out.push({ kind: 'field', key: 'f:currency', field: 'currency' });
    if (mapping.currency === null) out.push({ kind: 'fixedCurrency', key: 'fixedCurrency' });
    out.push({ kind: 'header', key: 'h:preview', title: s.preview });
    if (preview.length === 0) out.push({ kind: 'empty', key: 'empty' });
    for (const row of preview) out.push({ kind: 'preview', key: `p:${row.line}`, row });
    return out;
  }, [notice, dateOrder.ambiguous, mapping, twoColumns, preview, s.preview]);

  const set = (patch: Partial<LedgerMapping>): void => onChange({ ...mapping, ...patch });

  const fmt = (amount: bigint, code: string): string =>
    format(money(amount, code as CurrencyCode), { locale, trimZeros: true });

  const renderItem = ({ item }: ListRenderItemInfo<Item>) => {
    switch (item.kind) {
      case 'intro':
        return (
          <Text
            variant="body"
            style={{ color: theme.color.textMuted, paddingBottom: theme.spacing.md }}
          >
            {s.intro}
          </Text>
        );
      case 'notice':
        return (
          <View style={{ paddingBottom: theme.spacing.md }}>
            <Callout tone="positive">{item.text}</Callout>
          </View>
        );
      case 'field': {
        const value =
          item.field === 'notes'
            ? mapping.notes.length === 0
              ? s.none
              : mapping.notes.map((index) => columnName(index)).join(' + ')
            : columnName(mapping[item.field]);
        const required =
          (item.field === 'date' && gaps.includes('date')) ||
          ((item.field === 'amount' || item.field === 'debit') && gaps.includes('amount'));
        return (
          <FieldRow
            label={fieldLabel[item.field]}
            value={value}
            missing={required}
            onPress={() => setPicking(item.field)}
          />
        );
      }
      case 'fixedCurrency':
        return (
          <FieldRow
            label={s.currency}
            value={fill(s.currencyAll, { code: mapping.fixedCurrency ?? fallbackCurrency })}
            missing={false}
            onPress={() => setPicking('fixedCurrency')}
          />
        );
      case 'layout':
        return (
          <View style={{ gap: theme.spacing.sm, paddingVertical: theme.spacing.sm }}>
            <Text variant="caption" style={{ color: theme.color.textMuted }}>
              {s.amountLayout}
            </Text>
            <ChipRow
              wrap
              options={[
                { value: 'one', label: s.oneColumn },
                { value: 'two', label: s.twoColumns },
              ]}
              value={twoColumns ? 'two' : 'one'}
              onChange={(value) => {
                if (value === 'two' && !twoColumns) {
                  set({ amount: null, debit: mapping.amount, credit: null });
                } else if (value === 'one' && twoColumns) {
                  set({ amount: mapping.debit ?? mapping.credit, debit: null, credit: null });
                }
              }}
            />
          </View>
        );
      case 'sign':
        return (
          <View style={{ gap: theme.spacing.sm, paddingVertical: theme.spacing.sm }}>
            <Text variant="caption" style={{ color: theme.color.textMuted }}>
              {s.sign}
            </Text>
            <ChipRow<LedgerSign>
              wrap
              options={[
                { value: 'negativeIsExpense', label: s.signNegExp },
                { value: 'negativeIsIncome', label: s.signNegInc },
                { value: 'allExpense', label: s.signAllExp },
                { value: 'allIncome', label: s.signAllInc },
              ]}
              value={mapping.sign}
              onChange={(sign) => set({ sign })}
            />
          </View>
        );
      case 'dates':
        return (
          <View style={{ gap: theme.spacing.sm, paddingVertical: theme.spacing.sm }}>
            <Text
              variant="caption"
              style={{ color: item.ask ? theme.color.text : theme.color.textMuted }}
            >
              {item.ask ? s.datesAsk : s.dates}
            </Text>
            <ChipRow<ImportDateOrder>
              wrap
              options={[
                { value: 'dmy', label: s.dayFirst },
                { value: 'mdy', label: s.monthFirst },
              ]}
              value={mapping.dateOrder ?? dateOrder.order ?? 'dmy'}
              onChange={(order) => set({ dateOrder: order })}
            />
          </View>
        );
      case 'header':
        return (
          <View style={{ paddingTop: theme.spacing.lg, paddingBottom: theme.spacing.xs }}>
            <SectionHeader title={item.title} />
          </View>
        );
      case 'empty':
        return (
          <Text variant="caption" style={{ color: theme.color.textMuted }}>
            {s.previewEmpty}
          </Text>
        );
      case 'preview': {
        const { row } = item;
        if (!row.ok) {
          return (
            <View style={{ paddingVertical: theme.spacing.xs, minHeight: 44 }}>
              <Text variant="caption" style={{ color: theme.color.textMuted }}>
                {`#${row.line} · ${s.reasons[row.reason]}`}
              </Text>
            </View>
          );
        }
        const entry = row.row;
        const what = [entry.note, entry.description, entry.category]
          .filter((part) => part !== '')
          .join(' · ');
        const income = entry.kind === 'income';
        return (
          <View
            accessible
            accessibilityLabel={`${entry.date}, ${what}, ${income ? s.income : s.expense} ${fmt(entry.amount, entry.currency)}`}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: theme.spacing.md,
              paddingVertical: theme.spacing.xs,
              minHeight: 44,
            }}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="body" numberOfLines={1}>
                {what || (income ? s.income : s.expense)}
              </Text>
              <Text variant="caption" numberOfLines={1} style={{ color: theme.color.textMuted }}>
                {`${entry.date} · ${income ? s.income : s.expense}`}
              </Text>
            </View>
            <Text
              variant="body"
              style={{ color: income ? theme.color.positive : theme.color.text }}
            >
              {`${income ? '+' : '−'}${fmt(entry.amount, entry.currency)}`}
            </Text>
          </View>
        );
      }
    }
  };

  const single: SingleField | null =
    picking && picking !== 'notes' && picking !== 'fixedCurrency' ? picking : null;
  const optional = single !== 'date' && single !== 'amount';

  return (
    <>
      <FlashList
        data={items}
        extraData={`${locale}|${theme.scheme}|${JSON.stringify(mapping)}|${columns.length}`}
        keyExtractor={(item) => item.key}
        getItemType={(item) => item.kind}
        drawDistance={1500}
        renderItem={renderItem}
        ListFooterComponent={
          <View style={{ gap: theme.spacing.md, paddingTop: theme.spacing.lg }}>
            {gaps.length > 0 ? (
              <Text variant="caption" style={{ color: theme.color.textMuted }}>
                {s.needs}
              </Text>
            ) : null}
            <Button label={s.continue} fullWidth disabled={gaps.length > 0} onPress={onContinue} />
          </View>
        }
        contentContainerStyle={{ paddingHorizontal: theme.spacing.lg, paddingBottom: clearance }}
      />

      {single ? (
        <SheetOverlay title={fieldLabel[single]} onClose={() => setPicking(null)}>
          <View style={{ gap: theme.spacing.xs }}>
            {optional ? (
              <ChoiceRow
                label={s.none}
                selected={mapping[single] === null}
                leading={<ColumnGlyph icon="remove-circle-outline" />}
                onPress={() => {
                  set({ [single]: null } as Partial<LedgerMapping>);
                  setPicking(null);
                }}
              />
            ) : null}
            {columns.map((column) => (
              <ChoiceRow
                key={column.index}
                label={
                  column.sample
                    ? `${column.label} · ${fill(s.example, { value: column.sample })}`
                    : column.label
                }
                selected={mapping[single] === column.index}
                leading={<ColumnGlyph icon="grid-outline" />}
                onPress={() => {
                  // A column naming each row's currency outranks a fixed one.
                  set({
                    [single]: column.index,
                    ...(single === 'currency' ? { fixedCurrency: null } : {}),
                  });
                  setPicking(null);
                }}
              />
            ))}
          </View>
        </SheetOverlay>
      ) : null}

      {picking === 'notes' ? (
        <SheetOverlay title={s.notes} onClose={() => setPicking(null)}>
          <View style={{ gap: theme.spacing.xs }}>
            <Text variant="caption" style={{ color: theme.color.textMuted }}>
              {s.notesHint}
            </Text>
            {columns.map((column) => {
              const chosen = mapping.notes.includes(column.index);
              return (
                <ChoiceRow
                  key={column.index}
                  label={
                    column.sample
                      ? `${column.label} · ${fill(s.example, { value: column.sample })}`
                      : column.label
                  }
                  selected={chosen}
                  leading={<ColumnGlyph icon={chosen ? 'checkbox-outline' : 'square-outline'} />}
                  onPress={() =>
                    set({
                      notes: chosen
                        ? mapping.notes.filter((index) => index !== column.index)
                        : [...mapping.notes, column.index],
                    })
                  }
                />
              );
            })}
            <Button label={s.done} fullWidth onPress={() => setPicking(null)} />
          </View>
        </SheetOverlay>
      ) : null}

      {picking === 'fixedCurrency' ? (
        <CurrencySheet
          value={mapping.fixedCurrency ?? fallbackCurrency}
          title={s.currency}
          onPick={(code) => {
            set({ fixedCurrency: code as CurrencyCode });
            setPicking(null);
          }}
          onClose={() => setPicking(null)}
        />
      ) : null}
    </>
  );
}

function ColumnGlyph({ icon }: { icon: keyof typeof Ionicons.glyphMap }) {
  const theme = useTheme();
  return (
    <View style={{ width: 32, alignItems: 'center' }}>
      <Ionicons name={icon} size={iconSize.md} color={theme.color.textMuted} />
    </View>
  );
}

function FieldRow({
  label,
  value,
  missing,
  onPress,
}: {
  label: string;
  value: string;
  missing: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${value}`}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.md,
        paddingVertical: theme.spacing.sm,
        minHeight: 52,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Text variant="body" style={{ flex: 1 }} numberOfLines={1}>
        {label}
      </Text>
      <Text
        variant="caption"
        numberOfLines={1}
        style={{
          maxWidth: '55%',
          color: missing ? theme.color.negative : theme.color.brand,
        }}
      >
        {value}
      </Text>
      <Ionicons
        name={directionalIcon('chevron-forward')}
        size={iconSize.sm}
        color={theme.color.textMuted}
      />
    </Pressable>
  );
}
