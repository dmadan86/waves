/**
 * "Split with ...", "Move to a trip" and "Who was there?", on the voice screen.
 *
 * One sheet over the panel instead of the add-expense screen: pick the group
 * (unless it is fixed) and the people with tap chips, then save. The sheet only
 * collects the choice; the caller writes it (`onConfirm`) and reports a failure
 * back through `error`, so the choice survives and "Try again" is one tap.
 */

import { useEffect, useMemo, useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';

import { Button, Sheet, Text, useTheme } from '@waves/ui';

import { ListCard, ListItem } from '@/components/standard';

import { fill, useStrings } from '@/i18n';
import { rankGroups, togglePerson, type PersonChoice } from '@/lib/assistantInline';
import { readRecentSplitGroups, rememberSplitGroup } from '@/lib/recentSplitGroups';
import { PickChip } from './PickChip';

export interface InlinePeopleSheetProps {
  visible: boolean;
  title: string;
  confirmLabel: string;
  groups: readonly { id: string; name: string }[];
  /** The group cannot be changed (the trip, or the expense's own group). */
  lockGroup?: boolean;
  initialGroupId: string;
  peopleOf: (groupId: string) => PersonChoice[];
  /** Pre-selected people for the first group; 'all' selects everyone. */
  initialSelected: readonly string[] | 'all';
  /** How many people other than you must be picked. */
  minOthers: number;
  /** You may be left out (who was there on a bill you paid but missed). */
  selfOptional?: boolean;
  busy: boolean;
  error: string | null;
  onConfirm: (groupId: string, memberIds: string[]) => void;
  onClose: () => void;
}

export function InlinePeopleSheet({
  visible,
  title,
  confirmLabel,
  groups,
  lockGroup = false,
  initialGroupId,
  peopleOf,
  initialSelected,
  minOthers,
  selfOptional = false,
  busy,
  error,
  onConfirm,
  onClose,
}: InlinePeopleSheetProps) {
  const theme = useTheme();
  const { t } = useStrings();
  const s = t.inline;
  const [groupId, setGroupId] = useState(initialGroupId);
  const people = useMemo(() => peopleOf(groupId), [peopleOf, groupId]);
  const [picked, setPicked] = useState<string[]>(() =>
    initialSelected === 'all' ? peopleOf(initialGroupId).map((p) => p.id) : [...initialSelected],
  );
  // Choosing the group comes first; once chosen, the people. A group already named when the
  // sheet opens (the heard one) goes straight to the people, with "Change" to pick again.
  const [choosing, setChoosing] = useState(
    !lockGroup && groups.length > 1 && !groups.some((g) => g.id === initialGroupId),
  );
  const [query, setQuery] = useState('');
  const [recents, setRecents] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    void readRecentSplitGroups().then((list) => live && setRecents(list));
    return () => {
      live = false;
    };
  }, []);
  const ranked = useMemo(() => rankGroups(groups, recents, query), [groups, recents, query]);
  const groupName = groups.find((g) => g.id === groupId)?.name ?? '';
  const mine = people.find((p) => p.isViewer)?.id ?? null;
  // You are always in; the others are whoever is picked and still in the group.
  const others = people.filter((p) => !p.isViewer && picked.includes(p.id));
  const meIn = mine !== null && (!selfOptional || picked.includes(mine));
  const enough = others.length >= minOthers && (meIn || others.length > 0);

  const changeGroup = (id: string): void => {
    if (id === groupId) return;
    setGroupId(id);
    setPicked(initialSelected === 'all' ? peopleOf(id).map((p) => p.id) : []);
  };
  const chooseGroup = (id: string): void => {
    changeGroup(id);
    setChoosing(false);
    setQuery('');
  };

  return (
    <Sheet visible={visible} onClose={onClose} title={title} closeLabel={t.inline.close}>
      <ScrollView
        style={{ maxHeight: 420 }}
        contentContainerStyle={{ gap: theme.spacing.md }}
        keyboardShouldPersistTaps="handled"
      >
        {choosing ? (
          <View style={{ gap: theme.spacing.md }}>
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={t.askWaves.searchGroups}
              placeholderTextColor={theme.color.textFaint}
              accessibilityLabel={t.askWaves.searchGroups}
              autoCorrect={false}
              style={{
                minHeight: 44,
                paddingHorizontal: theme.spacing.md,
                borderRadius: theme.radius.md,
                borderWidth: 1,
                borderColor: theme.color.border,
                color: theme.color.text,
                fontSize: 16,
              }}
            />
            {ranked.recent.length > 0
              ? groupSection(theme, t.askWaves.recentGroups, ranked.recent, chooseGroup)
              : null}
            {ranked.rest.length > 0 ? (
              groupSection(
                theme,
                ranked.recent.length > 0 ? t.askWaves.allGroups : undefined,
                ranked.rest,
                chooseGroup,
              )
            ) : ranked.recent.length === 0 ? (
              <Text tone="muted">{t.askWaves.noGroupMatch}</Text>
            ) : null}
          </View>
        ) : !lockGroup && groups.length > 1 ? (
          <ListCard>
            <ListItem
              title={groupName}
              caption={t.askWaves.changeGroup}
              captionTone="brand"
              chevron
              onPress={() => setChoosing(true)}
              disabled={busy}
              accessibilityLabel={`${s.groupLabel}: ${groupName}. ${t.askWaves.changeGroup}`}
            />
          </ListCard>
        ) : null}
        {choosing ? null : (
          <View style={{ gap: theme.spacing.xs }}>
            <Text variant="micro" tone="muted">
              {s.peopleLabel}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs }}>
              {people.map((p) => (
                <PickChip
                  key={p.id}
                  label={p.isViewer ? s.you : p.name}
                  selected={p.isViewer ? meIn : picked.includes(p.id)}
                  disabled={busy || (p.isViewer && !selfOptional)}
                  onPress={() => setPicked((now) => togglePerson(now, p.id, people, !selfOptional))}
                />
              ))}
            </View>
          </View>
        )}
      </ScrollView>
      {choosing ? null : (
        <>
          {error ? (
            <Text
              variant="caption"
              style={{ color: theme.color.negative }}
              accessibilityLiveRegion="polite"
            >
              {error}
            </Text>
          ) : !enough ? (
            <Text variant="caption" tone="muted">
              {s.needSomeone}
            </Text>
          ) : (
            <Text variant="caption" tone="muted">
              {fill(s.peopleCount, { count: others.length + (meIn ? 1 : 0) })}
            </Text>
          )}
          <Button
            label={error ? s.retry : confirmLabel}
            fullWidth
            disabled={!enough || busy}
            onPress={() => {
              void rememberSplitGroup(groupId);
              onConfirm(groupId, [
                ...(selfOptional && meIn && mine ? [mine] : []),
                ...others.map((p) => p.id),
              ]);
            }}
          />
        </>
      )}
    </Sheet>
  );
}

function groupSection(
  theme: ReturnType<typeof useTheme>,
  title: string | undefined,
  rows: readonly { id: string; name: string }[],
  onPick: (id: string) => void,
) {
  return (
    <View key={title ?? 'rest'} style={{ gap: theme.spacing.xs }}>
      {title ? (
        <Text variant="micro" tone="muted">
          {title}
        </Text>
      ) : null}
      <ListCard>
        {rows.map((g, index) => (
          <ListItem
            key={g.id}
            title={g.name}
            accessibilityLabel={g.name}
            chevron
            divider={index < rows.length - 1}
            onPress={() => onPick(g.id)}
          />
        ))}
      </ListCard>
    </View>
  );
}
