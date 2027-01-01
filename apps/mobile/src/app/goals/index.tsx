/** Goals: what is being saved for, how far along it is, and the one sheet that adds or edits one. */

import { useRef, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ScrollView } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import type { Goal } from '@waves/core';
import { IconButton, iconSize, Screen, useTheme } from '@waves/ui';

import { GoalSheet } from '@/components/forecast/GoalSheet';
import { GoalRow } from '@/components/goals/GoalRow';
import { PersonalEmpty } from '@/components/personal/PersonalEmpty';
import { PersonalGuard } from '@/components/PersonalGuard';
import { ListCard, PlainHeader } from '@/components/standard';
import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { useGoals } from '@/data/goals';
import { todayIso } from '@/data/personal';
import { useSpaceCurrency, useSpaceName } from '@/data/personalWealth';
import { useStrings } from '@/i18n';
import { useBottomClearance } from '@/lib/clearance';
import { useAttempt } from '@/lib/useAttempt';

type Editing = { goal: Goal | null } | null;

function GoalsBody() {
  const theme = useTheme();
  const clearance = useBottomClearance();
  const [collapseRef, collapse] = useCollapsingTitle();
  const { t } = useStrings();
  const g = t.recurringPay.goals;
  const params = useLocalSearchParams<{ space?: string; add?: string; goal?: string }>();
  const { loaded, goals, put, remove } = useGoals(params.space);
  const currency = useSpaceCurrency(params.space);
  const spaceName = useSpaceName(params.space);
  const attempt = useAttempt('goals.write');
  const [today] = useState(todayIso);
  const [editing, setEditing] = useState<Editing>(params.add === '1' ? { goal: null } : null);
  // Home's row opens straight onto its goal, once, as soon as the goals are read.
  const [wanted, setWanted] = useState(params.goal);
  if (wanted && loaded) {
    setWanted(undefined);
    const goal = goals.find((x) => x.id === wanted);
    if (goal) setEditing({ goal });
  }
  const add = (): void => setEditing({ goal: null });
  const close = (): void => setEditing(null);
  // One write at a time (a second tap would mint a second goal); the sheet closes only once it is
  // saved, so a failure keeps what was typed. Only the sheet that wrote closes: another goal may
  // have been opened meanwhile.
  const writing = useRef(false);
  const write = (work: () => Promise<unknown>): void => {
    if (writing.current) return;
    writing.current = true;
    const wrote = editing;
    attempt(
      work()
        .then(() => setEditing((now) => (now === wrote ? null : now)))
        .finally(() => {
          writing.current = false;
        }),
    );
  };

  return (
    <Screen edges={[]}>
      {/* The empty state does not scroll, so its title stays in the bar. */}
      {goals.length === 0 ? (
        <PlainHeader title={g.title} subtitle={spaceName} />
      ) : (
        <PlainHeader
          title={g.title}
          subtitle={spaceName}
          collapse={collapse}
          trailing={
            <IconButton label={g.add} onPress={add}>
              <Ionicons name="add" size={iconSize.xxl} color={theme.color.brand} />
            </IconButton>
          }
        />
      )}
      {goals.length > 0 ? (
        <ScrollView
          ref={collapseRef}
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            paddingHorizontal: theme.spacing.lg,
            paddingBottom: clearance,
            gap: theme.spacing.md,
          }}
        >
          <LargeTitle collapse={collapse} title={g.title} subtitle={spaceName} />
          <ListCard>
            {goals.map((goal, i) => (
              <GoalRow
                key={goal.id}
                goal={goal}
                divider={i > 0}
                onPress={() => setEditing({ goal })}
              />
            ))}
          </ListCard>
        </ScrollView>
      ) : loaded ? (
        <PersonalEmpty
          icon="flag-outline"
          title={g.emptyTitle}
          body={g.emptyBody}
          action={g.add}
          onAction={add}
        />
      ) : null}
      <GoalSheet
        key={editing ? (editing.goal?.id ?? 'new') : 'closed'}
        visible={editing !== null}
        goal={editing?.goal ?? null}
        currency={editing?.goal?.currency ?? currency}
        today={today}
        onClose={close}
        onSave={(goal) => write(() => put(goal, editing?.goal))}
        onDelete={(id) => write(() => remove(id))}
      />
    </Screen>
  );
}

export default function GoalsScreen() {
  return (
    <PersonalGuard>
      <GoalsBody />
    </PersonalGuard>
  );
}
