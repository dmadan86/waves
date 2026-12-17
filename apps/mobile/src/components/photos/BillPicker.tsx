/**
 * The bills of one group, ticked to link a photo to (A88, mock frame 3a).
 *
 * Bills from the photo's own day first, then the rest newest first; a search
 * covers the rest by name or amount. Each row is a tick box: several bills is
 * the person's call, and clearing every tick leaves a plain group photo. A
 * bill's amount is a total, not a debt, so it is in plain ink. Linking never
 * changes a bill's amount or split.
 */

import { useMemo } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { FlashList } from '@shopify/flash-list';
import { Pressable, TextInput, View, useWindowDimensions } from 'react-native';

import { format, money, type CurrencyCode } from '@waves/core';
import { iconSize, Row, Text, useTheme } from '@waves/ui';

import { CategoryBadge } from '@/components/Category';
import { expenseTitle } from '@/data/expenseTitle';
import type { PhotoBill } from '@/data/groupPhotos';
import { fill, useStrings } from '@/i18n';
import { formatWith } from '@/lib/dates/format';
import { billChoices } from '@/lib/groupPhotoGrid';

type PickerRow =
  { kind: 'heading'; key: string; label: string } | { kind: 'bill'; key: string; bill: PhotoBill };

export function BillPicker({
  bills,
  photoDay,
  selected,
  onToggle,
  query,
  onQuery,
  payerLabel,
  disabled = false,
}: {
  bills: readonly PhotoBill[];
  /** The photo's day, 'YYYY-MM-DD', to put that day's bills first. */
  photoDay: string | null;
  selected: ReadonlySet<string>;
  onToggle: (billId: string) => void;
  query: string;
  onQuery: (query: string) => void;
  /** "Maya paid" / "You paid" for a bill. */
  payerLabel: (bill: PhotoBill) => string;
  /** While a save is in flight nothing can be ticked. */
  disabled?: boolean;
}): React.JSX.Element {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const s = t.photos;
  const { height } = useWindowDimensions();

  const rows = useMemo<PickerRow[]>(() => {
    const { sameDay, others } = billChoices(bills, photoDay, query);
    const out: PickerRow[] = [];
    if (sameDay.length > 0 && photoDay) {
      out.push({
        kind: 'heading',
        key: 'h:same',
        label: fill(s.sameDay, {
          day: formatWith(photoDay, locale, { weekday: 'short', day: 'numeric', month: 'short' }),
        }),
      });
      for (const bill of sameDay) out.push({ kind: 'bill', key: bill.id, bill });
    }
    if (others.length > 0) {
      if (sameDay.length > 0) out.push({ kind: 'heading', key: 'h:recent', label: s.recent });
      for (const bill of others) out.push({ kind: 'bill', key: bill.id, bill });
    }
    return out;
  }, [bills, photoDay, query, s, locale]);

  const renderItem = ({ item }: { item: PickerRow }) => {
    if (item.kind === 'heading') {
      return (
        <Text
          variant="micro"
          tone="muted"
          accessibilityRole="header"
          style={{ paddingTop: theme.spacing.md, paddingBottom: theme.spacing.xs }}
        >
          {item.label}
        </Text>
      );
    }
    const { bill } = item;
    const checked = selected.has(bill.id);
    const title = expenseTitle(bill.description, bill.category, t);
    const amount = format(money(bill.amountMinor, bill.currency as CurrencyCode), {
      locale,
      trimZeros: true,
    });
    const sub = `${formatWith(bill.date, locale, { day: 'numeric', month: 'short' })} · ${payerLabel(bill)}`;
    return (
      <Pressable
        onPress={() => onToggle(bill.id)}
        disabled={disabled}
        accessibilityRole="checkbox"
        accessibilityState={{ checked, disabled }}
        accessibilityLabel={`${title}, ${amount}, ${sub}`}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.spacing.md,
          minHeight: 60,
          borderTopWidth: 1,
          borderTopColor: theme.color.border,
          opacity: disabled ? 0.6 : 1,
        }}
      >
        <CategoryBadge
          category={bill.category}
          description={bill.description}
          size={40}
          shape="square"
        />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="subheading" numberOfLines={1}>
            {title}
          </Text>
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {sub}
          </Text>
        </View>
        <Text style={{ fontWeight: '600', fontVariant: ['tabular-nums'] }} numberOfLines={1}>
          {amount}
        </Text>
        <View
          style={{
            width: 22,
            height: 22,
            borderRadius: 6,
            borderWidth: 2,
            borderColor: checked ? theme.color.brand : theme.color.border,
            backgroundColor: checked ? theme.color.brand : 'transparent',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {checked ? <Ionicons name="checkmark" size={14} color={theme.color.onBrand} /> : null}
        </View>
      </Pressable>
    );
  };

  return (
    <View style={{ gap: theme.spacing.sm }}>
      <Row
        style={{
          alignItems: 'center',
          gap: theme.spacing.sm,
          height: 44,
          paddingHorizontal: theme.spacing.md,
          borderRadius: theme.radius.md,
          backgroundColor: theme.color.surfaceMuted,
        }}
      >
        <Ionicons name="search" size={iconSize.sm} color={theme.color.textMuted} />
        <TextInput
          value={query}
          onChangeText={onQuery}
          editable={!disabled}
          placeholder={s.searchBills}
          placeholderTextColor={theme.color.textMuted}
          accessibilityLabel={s.searchBills}
          autoCorrect={false}
          returnKeyType="search"
          selectionColor={theme.color.brand}
          style={{ flex: 1, fontSize: 15, color: theme.color.text, paddingVertical: 0 }}
        />
      </Row>
      <View style={{ height: Math.round(height * 0.42) }}>
        <FlashList
          data={rows}
          renderItem={renderItem}
          keyExtractor={(row) => row.key}
          getItemType={(row) => row.kind}
          extraData={`${[...selected].join(',')}|${disabled}|${locale}|${theme.scheme}`}
          drawDistance={1500}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <Text tone="muted" style={{ paddingVertical: theme.spacing.xl, textAlign: 'center' }}>
              {s.noBills}
            </Text>
          }
        />
      </View>
    </View>
  );
}
