/**
 * The agent's question, with tappable answers, as Waves' side of the chat. The
 * agent could not settle which of several amounts, groups or people was meant,
 * so it offers 2-4 choices: the question in bold on the Ask answer card, each
 * choice one of Ask's chips, and a tap answers at once (no Continue). When the
 * agent asked which group, the "Another group" chip opens a searchable list of
 * the reader's other groups in the card itself; a tap there answers at once too.
 *
 * Nothing here animates, so reduced motion needs no special case.
 */

import { useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, TextInput, View } from 'react-native';

import type { VoiceClarifyOption } from '@waves/core';
import { Chip, iconSize, Row, Text, useTheme } from '@waves/ui';

import { ChatCard } from '@/components/chat/ChatCard';
import { useStrings } from '@/i18n';
import {
  clarifyOptionViews,
  filterGroupChoices,
  type ClarifyOptionView,
} from '@/lib/voiceClarifyPure';

/** Past this many groups the list gets a search field. */
const SEARCH_FROM = 6;

export interface VoiceClarifyCardProps {
  question: string;
  options: readonly VoiceClarifyOption[];
  /** The reader's other groups, for a which-group question (see otherGroupChoices). */
  moreChoices?: readonly ClarifyOptionView[];
  /** A row was tapped: its answer text. */
  onPick: (answer: string) => void;
}

export function VoiceClarifyCard({
  question,
  options,
  moreChoices = [],
  onPick,
}: VoiceClarifyCardProps) {
  const theme = useTheme();
  const { t } = useStrings();
  const offered = clarifyOptionViews(options);
  const [browsing, setBrowsing] = useState(false);
  const [query, setQuery] = useState('');
  const others = moreChoices;
  const shown = filterGroupChoices(others, query);

  return (
    <ChatCard>
      <Text accessibilityRole="header" style={{ fontWeight: '700' }}>
        {question}
      </Text>

      <Row style={{ flexWrap: 'wrap', gap: theme.spacing.sm }}>
        {offered.map((view, index) => (
          <Chip
            key={`${index}-${view.answer}`}
            label={view.detail ? `${view.label} · ${view.detail}` : view.label}
            onCard
            icon={(color) => (
              <Ionicons
                name={view.icon as React.ComponentProps<typeof Ionicons>['name']}
                size={iconSize.sm}
                color={color}
              />
            )}
            onPress={() => onPick(view.answer)}
          />
        ))}
        {others.length > 0 && !browsing ? (
          <Chip
            label={t.voice.agentOtherGroup}
            onCard
            icon={(color) => <Ionicons name="chevron-down" size={iconSize.sm} color={color} />}
            onPress={() => setBrowsing(true)}
          />
        ) : null}
      </Row>

      {others.length > 0 && browsing ? (
        <View
          style={{
            gap: theme.spacing.xs,
            padding: theme.spacing.sm,
            borderRadius: theme.radius.lg,
            borderWidth: 1,
            borderColor: theme.color.border,
          }}
        >
          {others.length > SEARCH_FROM ? (
            <TextInput
              value={query}
              onChangeText={setQuery}
              autoFocus
              placeholder={t.voice.agentSearchGroups}
              placeholderTextColor={theme.color.textFaint}
              accessibilityLabel={t.voice.agentSearchGroups}
              style={{
                height: 44,
                paddingHorizontal: theme.spacing.md,
                borderRadius: theme.radius.md,
                backgroundColor: theme.color.surfaceMuted,
                fontSize: 16,
                color: theme.color.text,
              }}
            />
          ) : null}
          {shown.map((choice) => (
            <Pressable
              key={choice.answer}
              accessibilityRole="button"
              accessibilityLabel={
                choice.detail ? `${choice.label}, ${choice.detail}` : choice.label
              }
              onPress={() => onPick(choice.answer)}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: theme.spacing.sm,
                minHeight: 44,
                paddingHorizontal: theme.spacing.sm,
                borderRadius: theme.radius.md,
                backgroundColor: pressed ? theme.color.brandSoft : 'transparent',
              })}
            >
              <Ionicons name="people-outline" size={iconSize.base} color={theme.color.textMuted} />
              <Text numberOfLines={1} style={{ flex: 1, fontWeight: '600' }}>
                {choice.label}
              </Text>
              {choice.detail ? (
                <Text numberOfLines={1} tone="muted" style={{ maxWidth: '40%' }}>
                  {choice.detail}
                </Text>
              ) : null}
            </Pressable>
          ))}
          {shown.length === 0 ? (
            <Text tone="muted" style={{ padding: theme.spacing.sm }}>
              {t.voice.agentNoGroupMatch}
            </Text>
          ) : null}
        </View>
      ) : null}
    </ChatCard>
  );
}
