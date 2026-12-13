/**
 * The pieces the calm Ask Waves sheet and the calm full chat share: the person's dark bubble,
 * the capsule composer, a suggestion chip, and one message (a question or Waves' answer card).
 * Answers are the existing `AskAnswerCard`, already a surface card squared towards the question.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, TextInput, View } from 'react-native';

import { iconSize, Row, Text, useTheme } from '@waves/ui';

import { AskAnswerCard } from '@/components/ask/AskAnswerCard';
import { DictateButton } from '@/components/DictateButton';
import { useStrings } from '@/i18n';
import type { AskChipSpec, AskMessage } from '@/lib/ask/types';
import type { useAskChat } from '@/lib/ask/useAskChat';

import { useCalmAccent } from './CalmKit';

export const ASK_MAX = 500;

/** The person's own line: a dark capsule at the end side, its corner nearest the answer squared. */
export function UserBubble({ text }: { text: string }) {
  const theme = useTheme();
  return (
    <View
      style={{
        alignSelf: 'flex-end',
        maxWidth: '82%',
        backgroundColor: theme.color.selectedFill,
        borderRadius: theme.radius.xxl,
        borderBottomEndRadius: theme.radius.sm,
        paddingVertical: theme.spacing.sm,
        paddingHorizontal: theme.spacing.md,
      }}
    >
      <Text style={{ color: theme.color.onSelectedFill, fontWeight: '500', fontSize: 14 }}>
        {text}
      </Text>
    </View>
  );
}

/** Waves' plain line (the greeting), a surface bubble at the start side. */
export function WavesBubble({ text }: { text: string }) {
  const theme = useTheme();
  return (
    <View
      style={{
        alignSelf: 'flex-start',
        maxWidth: '84%',
        backgroundColor: theme.color.surface,
        borderWidth: 1,
        borderColor: theme.color.border,
        borderRadius: theme.radius.xxl,
        borderTopStartRadius: theme.radius.sm,
        paddingVertical: theme.spacing.sm,
        paddingHorizontal: theme.spacing.md,
      }}
    >
      <Text style={{ fontSize: 14 }}>{text}</Text>
    </View>
  );
}

/** A suggested question, a 36dp capsule that asks it when tapped. */
export function SuggestionChip({
  label,
  onPress,
  disabled,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={{ top: 4, bottom: 4 }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        alignSelf: 'flex-start',
        maxWidth: '100%',
        height: 36,
        justifyContent: 'center',
        paddingHorizontal: theme.spacing.md,
        borderRadius: theme.radius.pill,
        backgroundColor: theme.color.surface,
        borderWidth: 1,
        borderColor: theme.color.border,
        opacity: disabled ? 0.5 : pressed ? 0.7 : 1,
      })}
    >
      <Text numberOfLines={1} style={{ fontSize: 14 }}>
        {label}
      </Text>
    </Pressable>
  );
}

/** The capsule composer: optional attach, the field, the mic and the accent send button, 44dp. */
export function CalmComposer({
  value,
  onChange,
  onSend,
  canSend,
  placeholder,
  editable = true,
  onAttach,
  attachLabel,
  sendLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  canSend: boolean;
  placeholder: string;
  editable?: boolean;
  onAttach?: () => void;
  attachLabel?: string;
  sendLabel: string;
}) {
  const theme = useTheme();
  const accent = useCalmAccent();
  return (
    <Row
      style={{
        alignItems: 'center',
        gap: theme.spacing.xs,
        minHeight: 44,
        borderRadius: theme.radius.pill,
        backgroundColor: theme.color.surface,
        borderWidth: 1,
        borderColor: theme.color.border,
        paddingStart: onAttach ? theme.spacing.xs : theme.spacing.lg,
        paddingEnd: theme.spacing.xs,
      }}
    >
      {onAttach ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={attachLabel}
          hitSlop={6}
          disabled={!editable}
          onPress={onAttach}
          style={{
            width: 36,
            height: 36,
            borderRadius: theme.radius.pill,
            backgroundColor: theme.color.surfaceMuted,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: editable ? 1 : 0.45,
          }}
        >
          <Ionicons name="attach" size={iconSize.md} color={theme.color.text} />
        </Pressable>
      ) : null}
      <TextInput
        value={value}
        onChangeText={(next) => onChange(next.slice(0, ASK_MAX))}
        maxLength={ASK_MAX}
        multiline
        editable={editable}
        accessibilityLabel={placeholder}
        placeholder={placeholder}
        placeholderTextColor={theme.color.textFaint}
        style={{
          flex: 1,
          minHeight: 36,
          maxHeight: 120,
          fontSize: 15,
          color: theme.color.text,
          textAlignVertical: 'center',
          paddingHorizontal: theme.spacing.xs,
        }}
      />
      <DictateButton compact value={value} onChange={(next) => onChange(next.slice(0, ASK_MAX))} />
      {value.trim().length > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={sendLabel}
          accessibilityState={{ disabled: !canSend }}
          disabled={!canSend}
          hitSlop={4}
          onPress={onSend}
          style={{
            width: 36,
            height: 36,
            borderRadius: theme.radius.pill,
            backgroundColor: accent,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: canSend ? 1 : 0.45,
          }}
        >
          <Ionicons name="arrow-up" size={iconSize.md} color={theme.color.fixedWhite} />
        </Pressable>
      ) : null}
    </Row>
  );
}

type Chat = ReturnType<typeof useAskChat>;

/** One message of the chat: the person's question, or Waves' answer card with its actions. */
export function AskMessageCalm({
  item,
  chat,
  readOnly = false,
  onChip,
}: {
  item: AskMessage;
  chat: Chat;
  readOnly?: boolean;
  /** Read-only past days ask a chip again today. */
  onChip?: (chip: AskChipSpec) => void;
}) {
  const theme = useTheme();
  if (item.role === 'question') {
    return (
      <View style={{ paddingTop: theme.spacing.sm }}>
        <UserBubble text={item.text} />
      </View>
    );
  }
  return (
    <View style={{ paddingTop: theme.spacing.sm }}>
      {readOnly ? (
        <AskAnswerCard
          message={item}
          busy={chat.thinking}
          readOnly
          onChip={onChip ?? chat.askChip}
          onFeedback={() => undefined}
          kidsScreens={chat.kidsScreens}
        />
      ) : (
        <AskAnswerCard
          message={item}
          busy={chat.thinking}
          onChip={chat.askChip}
          onFeedback={(value) => chat.feedback(item.id, value)}
          onWatchAd={() => void chat.watchAd(item.id)}
          onAddCredits={chat.addCredits}
          onShareAgain={() => void chat.shareAgain(item.id)}
          kidsScreens={chat.kidsScreens}
        />
      )}
    </View>
  );
}

/** The chat's "thinking" line, in the same words the old screen uses. */
export function ThinkingLine() {
  const theme = useTheme();
  const { t } = useStrings();
  return (
    <Text
      variant="caption"
      tone="muted"
      accessibilityLiveRegion="polite"
      style={{ paddingVertical: theme.spacing.sm }}
    >
      {t.askChat.thinking}
    </Text>
  );
}
