/** Spend by category: a percent and a share bar per row, tappable when the caller gives it somewhere to go. */
import { View } from 'react-native';

import { Text, useTheme } from '@waves/ui';
import { resolveCategory } from '@waves/core';

import { CategoryBadge } from '@/components/Category';
import { LIST_TILE, ListItem } from '@/components/standard';
import type { PeriodCategory } from '@/lib/personalPeriod';

export function CategoryRows({
  rows,
  locale,
  labelFor,
  amountFor,
  onPressRow,
}: {
  rows: readonly PeriodCategory[];
  locale: string;
  labelFor: (category: string | null) => string;
  amountFor: (spent: bigint) => string;
  onPressRow?: (category: string | null) => void;
}) {
  const theme = useTheme();
  const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 });
  return (
    <>
      {rows.map((row, i) => (
        <ListItem
          key={row.category ?? 'none'}
          divider={i > 0}
          leading={
            <CategoryBadge category={row.category ?? 'other'} meta={null} size={LIST_TILE} />
          }
          title={labelFor(row.category)}
          subtitle={
            <View style={{ gap: 4 }}>
              <Text variant="caption" tone="muted">
                {percent.format(row.share)}
              </Text>
              <View
                style={{
                  height: 4,
                  borderRadius: 2,
                  backgroundColor: theme.color.brandSoft,
                  overflow: 'hidden',
                }}
              >
                <View
                  style={{
                    width: `${Math.max(2, Math.round(row.share * 100))}%`,
                    height: 4,
                    backgroundColor:
                      theme.tint[resolveCategory(row.category ?? 'other', null).tint].ink,
                  }}
                />
              </View>
            </View>
          }
          amount={amountFor(row.spent)}
          onPress={onPressRow ? () => onPressRow(row.category) : undefined}
        />
      ))}
    </>
  );
}
