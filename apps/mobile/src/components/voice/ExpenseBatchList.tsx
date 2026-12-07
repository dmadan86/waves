/**
 * The review of a sentence that held several expenses: "Expenses (2)" with Edit all, then
 * one row each (tick, category, name, amount, remove, ⋮), a Total, and the Paid by and
 * Split with rows. An unticked expense is kept on the screen but not saved. The rows are
 * the house `ListCard` + `ListItem`; the ⋮ is the shared `OverflowMenu`.
 */

import { useState, type ReactNode } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';

import { hapticLight, IconButton, iconSize, Text, useTheme } from '@waves/ui';

import { CategoryBadge } from '@/components/Category';
import { OverflowMenu } from '@/components/OverflowMenu';
import { PersonAvatar } from '@/components/PersonAvatar';
import { Checkbox } from '@/components/standard/Checkbox';
import { LIST_TILE, ListCard, ListItem, ListPill } from '@/components/standard/ListItem';
import { SectionHeader } from '@/components/standard/parts';
import { ValueTick } from '@/components/standard/ValueTick';
import { useStrings } from '@/i18n';
import { useRowAnchors } from '@/lib/useOverflowAnchor';

export interface BatchRow {
  key: string;
  note: string;
  category: string | null;
  included: boolean;
  /** Formatted amount, e.g. "₹500". */
  amountText: string;
}

/** Who shares, as the Split with row shows them. */
export interface BatchPerson {
  id: string;
  name: string;
  member?: Parameters<typeof PersonAvatar>[0]['member'];
  ghost?: boolean;
}

export function ExpenseBatchList({
  rows,
  fallbackNote,
  totalText,
  editing,
  onEditAll,
  onEditRow,
  renderEditor,
  onToggle,
  onRemove,
  onSplit,
  paidBy,
  split,
}: {
  rows: readonly BatchRow[];
  fallbackNote: string;
  totalText: string;
  /** 'all', one row's key, or nothing: those rows open in place for a correction. */
  editing: 'all' | string | null;
  onEditAll: () => void;
  onEditRow: (key: string) => void;
  renderEditor: (key: string) => ReactNode;
  onToggle: (key: string) => void;
  onRemove: (key: string) => void;
  /** Opens the split sheet on this expense; omitted when no group is chosen. */
  onSplit?: (key: string) => void;
  /** The Paid by row; omitted with no group. */
  paidBy?: { value: string; onPress: () => void };
  /** The Split with row; omitted with no group. */
  split?: { label: string; people: readonly BatchPerson[]; onPress: () => void };
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const anchors = useRowAnchors<string>();
  const [menuKey, setMenuKey] = useState<string | null>(null);
  const menuRow = rows.find((row) => row.key === menuKey);
  const nameOf = (row: BatchRow): string => {
    const note = row.note.trim() || fallbackNote;
    return note.charAt(0).toUpperCase() + note.slice(1);
  };

  return (
    <View style={{ gap: theme.spacing.md }}>
      <SectionHeader
        title={t.voiceScreen.expensesTitle.replace('{count}', String(rows.length))}
        action={{
          label: editing === 'all' ? t.voiceScreen.doneEditing : t.voiceScreen.editAll,
          onPress: onEditAll,
        }}
      />
      <ListCard>
        {rows.map((row, index) =>
          editing === 'all' || editing === row.key ? (
            <View key={row.key}>{renderEditor(row.key)}</View>
          ) : (
            <ListItem
              key={row.key}
              divider={index > 0}
              title={nameOf(row)}
              titleColor={row.included ? undefined : theme.color.textFaint}
              subtitle={
                <ValueTick value={row.amountText}>
                  <Text
                    variant="title"
                    style={{
                      fontWeight: '700',
                      color: row.included ? theme.color.text : theme.color.textFaint,
                    }}
                  >
                    {row.amountText}
                  </Text>
                </ValueTick>
              }
              accessibilityLabel={`${nameOf(row)}, ${row.amountText}`}
              leading={
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
                  <Checkbox
                    checked={row.included}
                    onPress={() => onToggle(row.key)}
                    accessibilityLabel={t.voiceScreen.includeExpense.replace(
                      '{name}',
                      row.note.trim() || fallbackNote,
                    )}
                  />
                  <CategoryBadge
                    category={row.category}
                    description={row.note}
                    size={LIST_TILE}
                    shape="square"
                  />
                </View>
              }
              onPress={() => onEditRow(row.key)}
              trailing={
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  {rows.length > 1 ? (
                    <IconButton label={t.captures.delete} onPress={() => onRemove(row.key)}>
                      <Ionicons
                        name="remove-circle-outline"
                        size={iconSize.lg}
                        color={theme.color.textMuted}
                      />
                    </IconButton>
                  ) : null}
                  <View ref={anchors.ref(row.key)} collapsable={false}>
                    <IconButton
                      label={t.group.more}
                      onPress={() => anchors.open(row.key, () => setMenuKey(row.key))}
                    >
                      <Ionicons
                        name="ellipsis-vertical"
                        size={iconSize.md}
                        color={theme.color.textMuted}
                      />
                    </IconButton>
                  </View>
                </View>
              }
            />
          ),
        )}
      </ListCard>

      <ListCard>
        <ListItem
          tint
          title={t.voiceScreen.totalLabel}
          leading={
            <Ionicons name="layers-outline" size={iconSize.lg} color={theme.color.textMuted} />
          }
          amount={
            <ValueTick value={totalText}>
              <Text variant="title" style={{ fontWeight: '700', color: theme.color.brand }}>
                {totalText}
              </Text>
            </ValueTick>
          }
          accessibilityLabel={`${t.voiceScreen.totalLabel}, ${totalText}`}
        />
      </ListCard>

      {paidBy ? (
        <ListCard>
          <ListItem
            title={t.voice.paidBy}
            leading={
              <Ionicons name="person-outline" size={iconSize.md} color={theme.color.textMuted} />
            }
            amount={paidBy.value}
            chevron
            onPress={paidBy.onPress}
          />
        </ListCard>
      ) : null}

      {split ? (
        <ListCard>
          <ListItem
            title={t.voiceScreen.splitWith}
            leading={
              <Ionicons name="people-outline" size={iconSize.md} color={theme.color.textMuted} />
            }
            subtitle={
              <View
                style={{
                  flexDirection: 'row',
                  gap: theme.spacing.sm,
                  paddingTop: theme.spacing.xs,
                }}
              >
                {split.people.slice(0, 4).map((person) => (
                  <PersonAvatar
                    key={person.id}
                    member={person.member}
                    name={person.name}
                    ghost={person.ghost}
                    size={32}
                  />
                ))}
                {split.people.length > 4 ? (
                  <Text variant="caption" tone="muted" style={{ alignSelf: 'center' }}>
                    +{split.people.length - 4}
                  </Text>
                ) : null}
              </View>
            }
            trailing={<ListPill label={split.label} onPress={split.onPress} />}
            onPress={split.onPress}
          />
        </ListCard>
      ) : null}

      <OverflowMenu
        visible={menuKey !== null}
        anchor={anchors.anchor}
        onClose={() => setMenuKey(null)}
        items={
          menuRow
            ? [
                {
                  icon: 'create-outline',
                  label: t.common.edit,
                  onPress: () => {
                    hapticLight();
                    onEditRow(menuRow.key);
                  },
                },
                ...(onSplit && menuRow.included
                  ? [
                      {
                        icon: 'people-outline' as const,
                        label: t.voiceScreen.splitMenu,
                        onPress: () => onSplit(menuRow.key),
                      },
                    ]
                  : []),
                {
                  icon: 'trash-outline',
                  label: t.captures.delete,
                  tone: 'danger' as const,
                  onPress: () => onRemove(menuRow.key),
                },
              ]
            : []
        }
      />
    </View>
  );
}
