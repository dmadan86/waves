/**
 * The voice chat's thread: the speaker's turns as bubbles at the end edge,
 * Waves' replies at the start edge, and a saved expense as a card with Undo.
 * Start/end, never left/right, so Arabic mirrors it.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { iconSize, Text, useTheme } from '@waves/ui';

import { fill, useStrings } from '@/i18n';
import type { SpendingLink } from '@/lib/assistantAnswers';
import type { SavedState } from '@/lib/followUpApply';
import type { ChatItem } from '@/lib/voiceChatPure';

export interface ChatThreadProps {
  items: readonly ChatItem[];
  amountOf: (state: SavedState) => string;
  onUndo: (itemId: string) => void;
  onOpenSaved: (state: SavedState) => void;
  onOpenDraft: (draftId: string) => void;
  onOpenLink: (link: SpendingLink) => void;
  onFullVoice: (words: string) => void;
}

function TextButton({
  label,
  onPress,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  accessibilityLabel?: string;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => ({
        minHeight: 44,
        justifyContent: 'center',
        paddingHorizontal: theme.spacing.xs,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Text variant="caption" tone="brand" style={{ fontWeight: '700' }}>
        {label}
      </Text>
    </Pressable>
  );
}

function WavesBubble({ children }: { children: React.ReactNode }) {
  const theme = useTheme();
  return (
    <View
      style={{
        alignSelf: 'flex-start',
        maxWidth: '88%',
        paddingHorizontal: theme.spacing.lg,
        paddingVertical: theme.spacing.md,
        borderRadius: theme.radius.lg,
        borderTopStartRadius: theme.radius.sm / 2,
        backgroundColor: theme.color.surface,
        borderWidth: 1,
        borderColor: theme.color.border,
        gap: theme.spacing.xs,
      }}
    >
      {children}
    </View>
  );
}

export function ChatThread({
  items,
  amountOf,
  onUndo,
  onOpenSaved,
  onOpenDraft,
  onOpenLink,
  onFullVoice,
}: ChatThreadProps) {
  const theme = useTheme();
  const { t } = useStrings();
  const c = t.voiceChat;

  return (
    <View style={{ gap: theme.spacing.md }}>
      {items.map((item) => {
        switch (item.kind) {
          case 'you':
            return (
              <View
                key={item.id}
                accessible
                accessibilityLabel={fill(c.youSaid, { text: item.text })}
                style={{
                  alignSelf: 'flex-end',
                  maxWidth: '85%',
                  paddingHorizontal: theme.spacing.lg,
                  paddingVertical: theme.spacing.md,
                  borderRadius: theme.radius.lg,
                  borderTopEndRadius: theme.radius.sm / 2,
                  backgroundColor: theme.color.buttonPrimary,
                }}
              >
                <Text tone="onButtonPrimary">{item.text}</Text>
              </View>
            );
          case 'thinking':
            return (
              <View
                key={item.id}
                accessibilityLiveRegion="polite"
                accessibilityLabel={c.reading}
                style={{ alignSelf: 'flex-start' }}
              >
                <WavesBubble>
                  <View
                    style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}
                  >
                    <ActivityIndicator size="small" color={theme.color.textMuted} />
                    <Text variant="caption" tone="muted">
                      {c.reading}
                    </Text>
                  </View>
                </WavesBubble>
              </View>
            );
          case 'saved': {
            const s = item.saved;
            return (
              <View
                key={item.id}
                accessibilityLiveRegion="polite"
                style={{
                  alignSelf: 'stretch',
                  borderRadius: theme.radius.lg,
                  backgroundColor: item.undone ? theme.color.surfaceMuted : theme.color.surface,
                  borderWidth: 1,
                  borderColor: item.undone ? theme.color.border : theme.color.pickedBorder,
                  padding: theme.spacing.lg,
                  gap: theme.spacing.sm,
                  opacity: item.undone ? 0.7 : 1,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.md }}>
                  <View
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 18,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: item.undone
                        ? theme.color.surfaceMuted
                        : theme.color.positiveSoft,
                    }}
                  >
                    <Ionicons
                      name={item.undone ? 'arrow-undo' : 'checkmark'}
                      size={iconSize.md}
                      color={item.undone ? theme.color.textMuted : theme.color.positive}
                    />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text
                      variant="heading"
                      numberOfLines={1}
                      style={item.undone ? { textDecorationLine: 'line-through' } : undefined}
                    >
                      {amountOf(s)}
                    </Text>
                    <Text variant="caption" tone="muted" numberOfLines={2}>
                      {`${s.description} · ${item.undone ? c.undone : fill(c.savedTo, { where: item.where })}`}
                    </Text>
                  </View>
                </View>
                {item.line && !item.undone ? (
                  <Text variant="caption" tone="positive">
                    {item.line}
                  </Text>
                ) : null}
                {item.undone ? null : (
                  <View
                    style={{
                      flexDirection: 'row',
                      justifyContent: 'flex-end',
                      gap: theme.spacing.md,
                    }}
                  >
                    <TextButton label={c.open} onPress={() => onOpenSaved(s)} />
                    <TextButton label={c.undo} onPress={() => onUndo(item.id)} />
                  </View>
                )}
              </View>
            );
          }
          case 'draft':
            return (
              <WavesBubble key={item.id}>
                <Text>{c.draftKept}</Text>
                <View style={{ flexDirection: 'row' }}>
                  <TextButton label={c.openDraft} onPress={() => onOpenDraft(item.draftId)} />
                </View>
              </WavesBubble>
            );
          case 'reply':
            return (
              <WavesBubble key={item.id}>
                <Text accessibilityLiveRegion="polite">{item.text}</Text>
                {item.link || item.fullVoice ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                    {item.link ? (
                      <TextButton label={item.link.label} onPress={() => onOpenLink(item.link!)} />
                    ) : null}
                    {item.fullVoice ? (
                      <TextButton
                        label={c.openFullVoice}
                        onPress={() => onFullVoice(item.fullVoice!)}
                      />
                    ) : null}
                  </View>
                ) : null}
              </WavesBubble>
            );
          case 'ask':
            return (
              <WavesBubble key={item.id}>
                <Text accessibilityLiveRegion="polite" style={{ fontWeight: '600' }}>
                  {item.text}
                </Text>
              </WavesBubble>
            );
        }
      })}
    </View>
  );
}
