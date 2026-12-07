/**
 * Who goes into a group the voice sentence is creating: each spoken name as "Joseph · from Goa
 * trip" (a person already known, added as themselves) or "Vivian · new", and "Which Joseph?"
 * with a chip per candidate when several fit.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';

import { hapticSelect, iconSize, Text, useTheme } from '@waves/ui';

import { PickChip } from '@/components/assistant/inline/PickChip';
import { ListCard } from '@/components/standard/ListItem';
import { useStrings } from '@/i18n';
import type { PersonPick } from '@/lib/voiceAgentListPure';
import type { GroupPersonRow } from '@/lib/voiceGroupPeople';

export function NewGroupPeople({
  rows,
  onPick,
}: {
  rows: readonly GroupPersonRow[];
  onPick: (index: number, pick: PersonPick) => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const s = t.voiceScreen;
  return (
    <ListCard>
      {rows.map((row, index) => {
        const chosen = row.pick === null ? undefined : row.candidates[row.pick];
        const choices = row.candidates.length > 0;
        return (
          <View
            key={`${row.spoken}-${index}`}
            style={{
              padding: theme.spacing.md,
              gap: theme.spacing.sm,
              borderTopWidth: index > 0 ? 1 : 0,
              borderTopColor: theme.color.border,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
              <Ionicons name="person-outline" size={iconSize.md} color={theme.color.textMuted} />
              <Text style={{ fontWeight: '600' }}>{chosen?.name ?? row.spoken.trim()}</Text>
              <Text variant="caption" tone={row.ambiguous ? 'negative' : 'muted'}>
                {row.ambiguous
                  ? s.whichPerson.replace('{name}', row.spoken.trim())
                  : chosen
                    ? `· ${s.personFrom.replace('{group}', chosen.from)}`
                    : `· ${s.personNew}`}
              </Text>
            </View>
            {choices ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm }}>
                {row.candidates.map((candidate, at) => (
                  <PickChip
                    key={`${candidate.name}-${candidate.from}`}
                    selected={row.pick === at}
                    label={`${candidate.name} · ${s.personFrom.replace('{group}', candidate.from)}`}
                    onPress={() => {
                      hapticSelect();
                      onPick(index, at);
                    }}
                  />
                ))}
                <PickChip
                  selected={row.pick === null && !row.ambiguous}
                  label={s.personNewPerson}
                  onPress={() => {
                    hapticSelect();
                    onPick(index, null);
                  }}
                />
              </View>
            ) : null}
          </View>
        );
      })}
    </ListCard>
  );
}
