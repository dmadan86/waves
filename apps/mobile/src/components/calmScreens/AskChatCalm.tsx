/**
 * Ask Waves, the full chat, calm assistant-style (behind the `calm_screens` tester flag): a round
 * back button, the title with its one-line promise, earlier chats, the space switcher, the
 * conversation, suggestions, then the capsule composer. It draws what `app/personal/ask` has
 * already worked out (the chat from `useAskChat`, the day being read, the typed text); the
 * route stays the single owner of that state, so switching this on or off changes nothing else.
 */

import type { RefObject } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { KeyboardAvoidingView, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Badge, Button, directionalIcon, iconSize, Row, Text, useTheme } from '@waves/ui';

import { useGroups } from '@/data/hooks';
import { fill, useStrings } from '@/i18n';
import type { AskChipSpec, AskMessage } from '@/lib/ask/types';
import type { useAskChat } from '@/lib/ask/useAskChat';
import { useBottomClearance } from '@/lib/clearance';
import { useGoBack } from '@/lib/navigation';
import { useViewerCompanyIds } from '@/lib/useCompanyTab';

import {
  ASK_MAX,
  AskMessageCalm,
  CalmComposer,
  SuggestionChip,
  ThinkingLine,
} from './AskCalmParts';
import { CalmGlow, CalmRoundButton } from './CalmKit';

type Chat = ReturnType<typeof useAskChat>;

export interface AskChatCalmProps {
  chat: Chat;
  space: string | undefined;
  spaceLabel: string;
  spaceIsHome: boolean;
  spacePhotoPath: string | null;
  onSpace: (space: string | undefined) => void;
  shown: readonly AskMessage[];
  /** A past day open to read: nothing is sent from it. */
  viewing: { day: string; label: string } | null;
  text: string;
  setText: (text: string) => void;
  send: () => void;
  canSend: boolean;
  cost: string | null;
  list: RefObject<FlashListRef<AskMessage> | null>;
  askAgainToday: (chip: AskChipSpec) => void;
  backToToday: () => void;
  openSessions: () => void;
  creditsLabel: string;
  creditsHighlight: boolean;
  /** The credits pill shows for free accounts; `null` hides it. */
  showCredits: boolean;
}

/** The mockup's space tabs: Personal, each Family, each company. Calm-only; the standard SpacePill stays for the classic chat. */
function AskSpaceTabs({
  current,
  locked,
  onSelect,
}: {
  current: string;
  locked: boolean;
  onSelect: (space: string | undefined) => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const companyIds = useViewerCompanyIds();
  const groups = useGroups().data ?? [];
  const tabs = [
    { id: 'money', label: t.spaces.personal },
    ...groups
      .filter((g) => g.type === 'home' || companyIds.includes(g.id))
      .map((g) => ({ id: g.id, label: g.name?.trim() || t.company.tab })),
  ];
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityRole="tablist"
      contentContainerStyle={{
        padding: 4,
        gap: 2,
        borderRadius: theme.radius.pill,
        backgroundColor: theme.color.surfaceMuted,
      }}
      style={{ flexGrow: 0, borderRadius: theme.radius.pill }}
    >
      {tabs.map((tab) => {
        const on = tab.id === current;
        return (
          <Pressable
            key={tab.id}
            accessibilityRole="tab"
            accessibilityState={{ selected: on, disabled: locked }}
            disabled={locked}
            hitSlop={{ top: 4, bottom: 4 }}
            onPress={() => onSelect(tab.id === 'money' ? undefined : tab.id)}
            style={{
              minHeight: 36,
              justifyContent: 'center',
              paddingHorizontal: theme.spacing.md,
              borderRadius: theme.radius.pill,
              backgroundColor: on ? theme.color.surface : 'transparent',
              opacity: locked && !on ? 0.5 : 1,
            }}
          >
            <Text numberOfLines={1} style={{ fontWeight: on ? '700' : '500' }}>
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function AskChatCalm({ list, ...p }: AskChatCalmProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const clearance = useBottomClearance();
  const { t } = useStrings();
  const s = t.askChat;
  const k = t.calmScreens;
  const goBack = useGoBack();
  const { chat } = p;
  const readOnly = p.viewing !== null;

  return (
    <View style={{ flex: 1 }}>
      <CalmGlow />
      <View
        style={{
          paddingTop: insets.top + theme.spacing.xs,
          paddingHorizontal: theme.spacing.lg,
          paddingBottom: theme.spacing.sm,
          gap: theme.spacing.sm,
        }}
      >
        <Row style={{ alignItems: 'center', justifyContent: 'space-between' }}>
          <CalmRoundButton label={t.common.back} onPress={goBack}>
            <Ionicons
              name={directionalIcon('arrow-back')}
              size={iconSize.md}
              color={theme.color.text}
            />
          </CalmRoundButton>
          <View style={{ flex: 1, alignItems: 'center', paddingHorizontal: theme.spacing.sm }}>
            <Text
              accessibilityRole="header"
              numberOfLines={1}
              style={{ fontWeight: '600', fontSize: 16 }}
            >
              {s.title}
            </Text>
            <Text variant="micro" tone="muted" numberOfLines={1}>
              {k.chatSubtitle}
            </Text>
          </View>
          <Row style={{ alignItems: 'center', gap: theme.spacing.xs }}>
            {chat.isPaid ? (
              <Badge label={s.pro} tone="brand" />
            ) : p.showCredits ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={p.creditsLabel}
                hitSlop={8}
                onPress={chat.addCredits}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: theme.spacing.xs,
                  borderRadius: theme.radius.pill,
                  paddingVertical: theme.spacing.xs,
                  paddingHorizontal: theme.spacing.sm,
                  backgroundColor: p.creditsHighlight
                    ? theme.color.warningSoft
                    : theme.color.brandSoft,
                }}
              >
                <Ionicons
                  name="flash-outline"
                  size={iconSize.sm}
                  color={p.creditsHighlight ? theme.color.warning : theme.color.brand}
                />
                <Text variant="caption" style={{ fontWeight: '700' }}>
                  {p.creditsLabel}
                </Text>
              </Pressable>
            ) : null}
            {chat.messages.length > 0 && !readOnly ? (
              <CalmRoundButton label={s.newChat} onPress={chat.newChat}>
                <Ionicons name="create-outline" size={iconSize.md} color={theme.color.text} />
              </CalmRoundButton>
            ) : null}
            {chat.ready ? (
              <CalmRoundButton label={t.askSessions.title} onPress={p.openSessions}>
                <Ionicons name="time-outline" size={iconSize.md} color={theme.color.text} />
              </CalmRoundButton>
            ) : null}
          </Row>
        </Row>
        <AskSpaceTabs current={p.space ?? 'money'} locked={chat.busy} onSelect={p.onSpace} />
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        {p.viewing ? (
          <View
            accessibilityRole="summary"
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: theme.spacing.sm,
              marginHorizontal: theme.spacing.lg,
              marginBottom: theme.spacing.sm,
              paddingHorizontal: theme.spacing.md,
              paddingVertical: theme.spacing.sm,
              borderRadius: theme.radius.md,
              backgroundColor: theme.color.brandSoft,
            }}
          >
            <Ionicons name="time-outline" size={iconSize.sm} color={theme.color.brand} />
            <Text variant="caption" style={{ flexShrink: 1, color: theme.color.brand }}>
              {fill(t.askSessions.banner, { date: p.viewing.label })}
            </Text>
          </View>
        ) : null}
        <FlashList
          ref={list}
          data={p.shown as AskMessage[]}
          extraData={`${theme.scheme}|${chat.thinking}|${p.viewing?.day ?? ''}`}
          keyExtractor={(item) => item.id}
          getItemType={(item) => item.role}
          drawDistance={1500}
          maintainVisibleContentPosition={{ disabled: true }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          renderItem={({ item }) => (
            <AskMessageCalm
              item={item}
              chat={chat}
              readOnly={readOnly}
              onChip={readOnly ? p.askAgainToday : undefined}
            />
          )}
          ListEmptyComponent={
            chat.ready ? (
              <View style={{ paddingVertical: theme.spacing.xxxl, gap: theme.spacing.xs }}>
                <Text style={{ fontWeight: '600', fontSize: 16, textAlign: 'center' }}>
                  {s.emptyTitle}
                </Text>
                <Text tone="muted" style={{ textAlign: 'center' }}>
                  {s.emptyBody}
                </Text>
              </View>
            ) : null
          }
          ListFooterComponent={chat.thinking && !readOnly ? <ThinkingLine /> : null}
          contentContainerStyle={{
            paddingHorizontal: theme.spacing.lg,
            paddingBottom: theme.spacing.md,
          }}
          showsVerticalScrollIndicator={false}
        />
        {readOnly ? (
          <View style={{ paddingHorizontal: theme.spacing.lg, paddingBottom: clearance }}>
            <Button
              label={t.askSessions.backToToday}
              variant="secondary"
              fullWidth
              onPress={p.backToToday}
            />
          </View>
        ) : (
          <View
            style={{
              paddingHorizontal: theme.spacing.lg,
              paddingBottom: clearance,
              gap: theme.spacing.sm,
            }}
          >
            {chat.chips.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                accessibilityLabel={s.chipsLabel}
                style={{ flexGrow: 0 }}
                contentContainerStyle={{ gap: theme.spacing.sm }}
              >
                {chat.chips.map((chip) => (
                  <SuggestionChip
                    key={chip.id}
                    label={chip.label}
                    disabled={chat.thinking}
                    onPress={() => chat.askChip(chip)}
                  />
                ))}
              </ScrollView>
            ) : null}
            {chat.attachment ? (
              <Row
                style={{
                  alignSelf: 'flex-start',
                  alignItems: 'center',
                  gap: theme.spacing.xs,
                  maxWidth: '100%',
                  borderRadius: theme.radius.pill,
                  backgroundColor: theme.color.brandSoft,
                  paddingVertical: theme.spacing.xs,
                  paddingStart: theme.spacing.sm,
                  paddingEnd: theme.spacing.xs,
                }}
              >
                <Ionicons name="attach" size={iconSize.sm} color={theme.color.brand} />
                <Text
                  variant="caption"
                  numberOfLines={1}
                  style={{ flexShrink: 1, color: theme.color.brand }}
                >
                  {fill(t.askV2.attachChip, {
                    name: chat.attachment.name,
                    n: chat.attachment.count,
                  })}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t.askV2.attachRemove}
                  hitSlop={10}
                  onPress={chat.removeAttachment}
                >
                  <Ionicons name="close-circle" size={iconSize.sm} color={theme.color.brand} />
                </Pressable>
              </Row>
            ) : null}
            <CalmComposer
              value={p.text}
              onChange={p.setText}
              onSend={p.send}
              canSend={p.canSend}
              editable={!chat.thinking}
              placeholder={s.placeholder}
              sendLabel={s.send}
              onAttach={p.space ? undefined : chat.attachStatement}
              attachLabel={t.askV2.attach}
            />
            {p.cost ? (
              <Row style={{ alignItems: 'center', gap: theme.spacing.xs }}>
                <Ionicons
                  name="sparkles-outline"
                  size={iconSize.sm}
                  color={theme.color.textMuted}
                />
                <Text variant="micro" tone="muted" accessibilityLiveRegion="polite">
                  {p.cost}
                </Text>
              </Row>
            ) : null}
            {p.text.length >= ASK_MAX - 100 ? (
              <Text variant="micro" tone="muted">
                {fill(t.spendingAsk.counter, { n: p.text.length, max: ASK_MAX })}
              </Text>
            ) : null}
          </View>
        )}
      </KeyboardAvoidingView>
    </View>
  );
}
