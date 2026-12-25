/**
 * The review's compact expense rows: category icon on the left, the words, a
 * quiet "Category · Today" line, the amount on the right and a chevron that says
 * the row opens. A row with a question carries it inline underneath. Nothing
 * else is shown until a row is tapped.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { iconSize, Text, useTheme } from '@waves/ui';

import { CategoryBadge } from '@/components/Category';
import { ListCard } from '@/components/standard';

export interface ReviewRowModel {
  key: string;
  category: string | null;
  title: string;
  secondary: string;
  amountText: string;
  /** Waiting on an answer: drawn quieter, with `children` below. */
  unresolved: boolean;
  /** A light question shown under the row without holding it back. */
  hint?: boolean;
}

export function ExpenseReviewRow({
  row,
  editLabel,
  onPress,
  last,
  children,
}: {
  row: ReviewRowModel;
  editLabel: string;
  onPress: () => void;
  last: boolean;
  children?: ReactNode;
}) {
  const theme = useTheme();
  return (
    <View
      style={{
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: theme.color.border,
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${editLabel}: ${row.title}, ${row.amountText}`}
        onPress={onPress}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.spacing.md,
          minHeight: 56,
          paddingHorizontal: theme.spacing.md,
          paddingVertical: theme.spacing.sm,
          opacity: pressed ? 0.6 : row.unresolved ? 0.75 : 1,
        })}
      >
        <CategoryBadge category={row.category} description={row.title} size={40} />
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={{ fontWeight: '600' }}>
            {row.title}
          </Text>
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {row.secondary}
          </Text>
        </View>
        <Text style={{ fontWeight: '700' }}>{row.amountText}</Text>
        <Ionicons name="chevron-forward" size={iconSize.sm} color={theme.color.textFaint} />
      </Pressable>
      {children ? (
        <View style={{ paddingHorizontal: theme.spacing.md, paddingBottom: theme.spacing.md }}>
          {children}
        </View>
      ) : null}
    </View>
  );
}

export function ExpenseReviewList({
  rows,
  editLabel,
  onOpen,
  renderQuestion,
}: {
  rows: readonly ReviewRowModel[];
  editLabel: string;
  onOpen: (key: string) => void;
  renderQuestion: (row: ReviewRowModel) => ReactNode;
}) {
  return (
    <ListCard>
      {rows.map((row, index) => (
        <ExpenseReviewRow
          key={row.key}
          row={row}
          editLabel={editLabel}
          last={index === rows.length - 1}
          onPress={() => onOpen(row.key)}
        >
          {row.unresolved || row.hint ? renderQuestion(row) : null}
        </ExpenseReviewRow>
      ))}
    </ListCard>
  );
}
