/**
 * The one compact "saved" confirmation: a title, the saved rows (icon, words,
 * where · day, amount at the end) with a total when there are several, and Undo
 * where it can be taken back. "Say another" is the screen's primary button.
 */

import { View } from 'react-native';

import { Button, Text, useTheme } from '@waves/ui';

import { CategoryBadge } from '@/components/Category';
import { ListCard, ListItem } from '@/components/standard';

export interface SavedRowModel {
  key: string;
  category: string | null;
  title: string;
  secondary: string;
  amountText: string;
}

export function SavedConfirmation({
  title,
  rows,
  totalLabel,
  totalText,
  undoLabel,
  onUndo,
}: {
  title: string;
  rows: readonly SavedRowModel[];
  totalLabel: string;
  /** Shown as a last row when there is more than one and one currency. */
  totalText: string | null;
  undoLabel: string;
  onUndo?: () => void;
}) {
  const theme = useTheme();
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{ gap: theme.spacing.md, paddingTop: theme.spacing.md }}
    >
      <Text variant="heading">{title}</Text>
      <ListCard>
        {rows.map((row, index) => (
          <ListItem
            key={row.key}
            leading={<CategoryBadge category={row.category} description={row.title} size={40} />}
            title={row.title}
            subtitle={row.secondary}
            amount={row.amountText}
            divider={index < rows.length - 1 || (rows.length > 1 && totalText !== null)}
          />
        ))}
        {rows.length > 1 && totalText ? (
          <ListItem title={totalLabel} amount={totalText} strong />
        ) : null}
      </ListCard>
      {onUndo ? (
        <View style={{ alignItems: 'flex-start' }}>
          <Button label={undoLabel} variant="secondary" size="sm" onPress={onUndo} />
        </View>
      ) : null}
    </View>
  );
}
