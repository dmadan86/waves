/**
 * The review's one open question, as Waves' side of the chat: the Ask answer
 * card with a warning label row, the question in bold, and its answers as the
 * same chips Ask offers. A tap on a chip is the answer; the card never holds a
 * selection or a Continue. The screen decides which question is up (see
 * `lib/voiceReviewPure`) and shows nothing else of the review meanwhile.
 */

import Ionicons from '@expo/vector-icons/Ionicons';

import { Chip, iconSize, Row, Text, useTheme } from '@waves/ui';

import { ChatCard } from '@/components/chat/ChatCard';
import { useStrings } from '@/i18n';

export interface ReviewOption {
  key: string;
  label: string;
}

export function ReviewQuestionCard({
  title,
  options,
  onSelect,
  action,
}: {
  title: string;
  options: readonly ReviewOption[];
  /** A chip was tapped: its key is the answer. */
  onSelect?: (key: string) => void;
  /** A way out of the chips: open the full list. */
  action?: { label: string; onPress: () => void };
}) {
  const theme = useTheme();
  const { t } = useStrings();
  return (
    <ChatCard
      accessibilityRole="alert"
      label={{ icon: 'alert-circle-outline', text: t.voiceScreen.statusCheck, tone: 'warning' }}
    >
      <Text style={{ fontWeight: '700' }}>{title}</Text>
      <Row style={{ flexWrap: 'wrap', gap: theme.spacing.sm }}>
        {options.map((option) => (
          <Chip
            key={option.key}
            label={option.label}
            onCard
            onPress={() => onSelect?.(option.key)}
          />
        ))}
        {action ? (
          <Chip
            label={action.label}
            onCard
            icon={(color) => <Ionicons name="list-outline" size={iconSize.sm} color={color} />}
            onPress={action.onPress}
          />
        ) : null}
      </Row>
    </ChatCard>
  );
}
