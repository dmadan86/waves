/**
 * "Ask anything." over Today (calm screens): a bottom sheet with Waves' greeting, the last
 * question and answer, three suggested questions and the composer. It is the same chat as the
 * full screen (`useAskChat`, one session per day on this phone), so what is asked here is
 * there when the full chat opens. The sheet only mounts its chat while it is open.
 */

import { useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native';

import { iconSize, Row, Sheet, Text, useTheme } from '@waves/ui';

import { AiConsentSheet } from '@/components/AiConsentSheet';
import { fill, useStrings } from '@/i18n';
import { mayAsk } from '@/lib/ask/sessions';
import { useAskChat } from '@/lib/ask/useAskChat';
import { router } from '@/lib/navigation';
import { setCalmPanel } from '@/lib/calmDockStore';
import { useProfileForDisplay } from '@/lib/profileCache';

import {
  AskMessageCalm,
  CalmComposer,
  SuggestionChip,
  ThinkingLine,
  WavesBubble,
} from './AskCalmParts';
import { CalmRoundButton } from './CalmKit';

function Body({ onClose }: { onClose: () => void }) {
  const theme = useTheme();
  const { t } = useStrings();
  const k = t.calmScreens;
  const chat = useAskChat({});
  const profile = useProfileForDisplay();
  const [hour] = useState(() => new Date().getHours());
  const first = (profile?.display_name ?? '').trim().split(/\s+/)[0] ?? '';
  const hello = first
    ? fill(hour < 12 ? k.askHelloMorning : hour < 18 ? k.askHelloAfternoon : k.askHelloEvening, {
        name: first,
      })
    : k.askHello;
  const [text, setText] = useState('');
  const canSend = mayAsk({ readOnly: false, thinking: chat.thinking, text });
  // The sheet shows the latest exchange only; the full chat keeps the whole day.
  const recent = chat.messages.slice(-2);
  const send = (): void => {
    if (!canSend) return;
    const question = text.trim();
    setText('');
    void chat.ask(question);
  };

  return (
    <View style={{ flex: 1, gap: theme.spacing.sm }}>
      <Row style={{ alignItems: 'center', justifyContent: 'space-between' }}>
        <Text accessibilityRole="header" style={{ fontSize: 24, letterSpacing: -0.4 }}>
          <Text style={{ fontSize: 24, fontWeight: '300' }}>{`${k.askLead} `}</Text>
          <Text style={{ fontSize: 24, fontWeight: '700' }}>{k.askBold}</Text>
        </Text>
        <Row style={{ alignItems: 'center', gap: theme.spacing.sm }}>
          <CalmRoundButton
            label={k.openChat}
            onPress={() => {
              onClose();
              router.push('/personal/ask');
            }}
          >
            <Ionicons name="expand-outline" size={iconSize.md} color={theme.color.text} />
          </CalmRoundButton>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.spaces.personal}
            hitSlop={{ top: 8, bottom: 8 }}
            onPress={() => {
              onClose();
              setCalmPanel('spaces');
            }}
            style={{
              height: 34,
              borderRadius: 17,
              paddingHorizontal: 14,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              backgroundColor: theme.color.surface,
              borderWidth: 1,
              borderColor: theme.color.border,
            }}
          >
            <Text style={{ fontSize: 13, fontWeight: '500' }}>{t.spaces.personal}</Text>
            <Ionicons name="chevron-down" size={12} color={theme.color.text} />
          </Pressable>
        </Row>
      </Row>
      <Text variant="caption" tone="muted">
        {k.askSubtitle}
      </Text>
      <ScrollView
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ gap: theme.spacing.xs, paddingVertical: theme.spacing.xs }}
      >
        {recent.length === 0 ? <WavesBubble text={hello} /> : null}
        {recent.map((item) => (
          <AskMessageCalm key={item.id} item={item} chat={chat} />
        ))}
        {chat.thinking ? <ThinkingLine /> : null}
      </ScrollView>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        style={{ flexGrow: 0 }}
        contentContainerStyle={{ gap: theme.spacing.sm }}
      >
        {chat.chips.slice(0, 3).map((chip) => (
          <SuggestionChip
            key={chip.id}
            label={chip.label}
            disabled={chat.thinking}
            onPress={() => chat.askChip(chip)}
          />
        ))}
        {k.askFallbackChips.slice(0, Math.max(0, 3 - chat.chips.length)).map((label) => (
          <SuggestionChip
            key={label}
            label={label}
            disabled={chat.thinking}
            onPress={() => void chat.ask(label)}
          />
        ))}
      </ScrollView>
      <CalmComposer
        value={text}
        onChange={setText}
        onSend={send}
        canSend={canSend}
        editable={!chat.thinking}
        placeholder={fill(k.askPlaceholder, { space: t.spaces.personal })}
        sendLabel={t.askChat.send}
      />
      {chat.adSheet}
      {chat.creditsSheet}
      <AiConsentSheet
        visible={chat.consent.visible}
        onAllow={chat.consent.onAllow}
        onNotNow={chat.consent.onNotNow}
      />
    </View>
  );
}

export function AskSheetCalm({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { t } = useStrings();
  const { height } = useWindowDimensions();
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      closeLabel={t.calmScreens.closeSheet}
      style={{ height: Math.round(height * 0.78) }}
    >
      {visible ? <Body onClose={onClose} /> : null}
    </Sheet>
  );
}
