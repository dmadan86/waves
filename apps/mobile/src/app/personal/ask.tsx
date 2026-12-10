/**
 * Ask Waves: a chat about your own money, answered on the phone first.
 *
 * Every question, free or Pro, is first read on the phone with no network
 * call: a chip carries its question, typed (or spoken) text goes through the
 * same on-device readers the voice assistant uses, and the answer is a card
 * drawn from the local ledger and mirror. Only a question the phone cannot read
 * goes further: Pro asks the model (behind the AI consent sheet), free gets the
 * nearest free questions and the Pro offer. The routing and every figure are
 * pure functions in `lib/ask`, tested in node.
 *
 * The chat is kept on this phone only (AsyncStorage), never synced; New chat
 * clears it. A household (`?space=`) asks about the group's shared spend,
 * which only the server reads, so there every question goes to the model.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  TextInput,
  View,
  type ViewStyle,
} from 'react-native';

import { Badge, Chip, iconSize, Row, Screen, Text, useTheme } from '@waves/ui';

import { AskAnswerCard } from '@/components/ask/AskAnswerCard';
import { AiConsentSheet } from '@/components/AiConsentSheet';
import { DictateButton } from '@/components/DictateButton';
import { PersonalGuard } from '@/components/PersonalGuard';
import { PlainHeader } from '@/components/standard';
import { todayIso } from '@/data/personal';
import { useSpaceName } from '@/data/personalWealth';
import { fill, useStrings } from '@/i18n';
import { homeChipRequest } from '@/lib/ask/chips';
import type { AskMessage } from '@/lib/ask/types';
import { useAskChat } from '@/lib/ask/useAskChat';
import { useBottomClearance } from '@/lib/clearance';
import { dateTimeFormat } from '@/lib/dateTimeFormat';

const MAX = 500;
/** Shown once the question is this close to the limit. */
const COUNTER_FROM = 400;

function Thinking({ label }: { label: string }) {
  const theme = useTheme();
  return (
    <Row
      style={{ alignItems: 'center', gap: theme.spacing.sm, paddingVertical: theme.spacing.sm }}
      accessibilityLiveRegion="polite"
    >
      <ActivityIndicator color={theme.color.brand} />
      <Text tone="muted">{label}</Text>
    </Row>
  );
}

function EmptyChat({ title, body }: { title: string; body: string }) {
  const theme = useTheme();
  return (
    <View
      style={{
        alignItems: 'center',
        gap: theme.spacing.sm,
        paddingVertical: theme.spacing.xl * 2,
        paddingHorizontal: theme.spacing.lg,
      }}
    >
      <Ionicons name="chatbubbles-outline" size={iconSize.lg * 2} color={theme.color.brand} />
      <Text variant="heading" style={{ textAlign: 'center' }}>
        {title}
      </Text>
      <Text tone="muted" style={{ textAlign: 'center' }}>
        {body}
      </Text>
    </View>
  );
}

function AskScreenBody() {
  const theme = useTheme();
  const clearance = useBottomClearance();
  const { t, locale } = useStrings();
  const s = t.askChat;
  // Opened from a household (`?space=`): the same question over the group's shared spend.
  const { space, q, go, chip, category } = useLocalSearchParams<{
    space?: string;
    q?: string;
    go?: string;
    chip?: string;
    category?: string;
  }>();
  const spaceName = useSpaceName(space);
  const chat = useAskChat({ space, householdName: spaceName ?? undefined });
  // `q`: the Home card's question, carried over to continue here.
  const [text, setText] = useState(go === '1' ? '' : (q ?? '').slice(0, MAX));
  const list = useRef<FlashListRef<AskMessage>>(null);

  const timeLabel = useMemo(() => {
    const f = dateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' });
    return (at: number): string => f.format(new Date(at));
  }, [locale]);

  // A new message scrolls the chat to it.
  const count = chat.messages.length;
  useEffect(() => {
    if (count === 0) return;
    const id = setTimeout(() => list.current?.scrollToEnd({ animated: true }), 80);
    return () => clearTimeout(id);
  }, [count, chat.thinking]);

  // `go=1`: a chip on the Home card opened this screen to ask its question at once.
  // The chip's own request is answered (its words may be Tamil or Arabic, which the
  // readers do not parse); `q` is only the label shown as the question.
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current || go !== '1' || !chat.ready) return;
    const question = (q ?? '').trim().slice(0, MAX);
    if (!question) return;
    asked.current = true;
    const request = homeChipRequest({ chip, category }, todayIso());
    if (request) chat.askChip({ id: `home:${chip}`, label: question, request });
    else void chat.ask(question);
  }, [go, q, chip, category, chat]);

  const send = (): void => {
    const question = text.trim();
    if (!question || chat.thinking) return;
    setText('');
    void chat.ask(question);
  };

  const canSend = text.trim() !== '' && !chat.thinking;
  const bubble: ViewStyle = {
    alignSelf: 'flex-end',
    maxWidth: '85%',
    backgroundColor: theme.color.brand,
    borderRadius: theme.radius.lg,
    borderBottomEndRadius: theme.radius.sm,
    paddingVertical: theme.spacing.sm,
    paddingHorizontal: theme.spacing.md,
  };

  const renderItem = ({ item }: { item: AskMessage }) =>
    item.role === 'question' ? (
      <View style={{ gap: 2, paddingTop: theme.spacing.md, alignItems: 'flex-end' }}>
        <View style={bubble}>
          <Text style={{ color: theme.color.onBrand }}>{item.text}</Text>
        </View>
        <Text variant="micro" tone="muted">
          {timeLabel(item.at)}
        </Text>
      </View>
    ) : (
      <View style={{ gap: 2, paddingTop: theme.spacing.sm }}>
        <AskAnswerCard
          message={item}
          busy={chat.thinking}
          onChip={chat.askChip}
          onFeedback={(value) => chat.feedback(item.id, value)}
        />
        <Text variant="micro" tone="muted">
          {timeLabel(item.at)}
        </Text>
      </View>
    );

  return (
    <Screen edges={[]}>
      <PlainHeader
        title={s.title}
        subtitle={spaceName}
        trailing={
          <Row style={{ alignItems: 'center', gap: theme.spacing.sm }}>
            {chat.isPaid ? <Badge label={s.pro} tone="brand" /> : null}
            {count > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={s.newChat}
                hitSlop={12}
                onPress={chat.newChat}
                style={{ padding: theme.spacing.xs }}
              >
                <Ionicons name="create-outline" size={iconSize.md} color={theme.color.text} />
              </Pressable>
            ) : null}
          </Row>
        }
      />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        {chat.chips.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            accessibilityLabel={s.chipsLabel}
            style={{ flexGrow: 0 }}
            contentContainerStyle={{
              gap: theme.spacing.sm,
              paddingHorizontal: theme.spacing.lg,
              paddingVertical: theme.spacing.sm,
            }}
          >
            {chat.chips.map((chip) => (
              <Chip
                key={chip.id}
                label={chip.label}
                onPress={chat.thinking ? undefined : () => chat.askChip(chip)}
              />
            ))}
          </ScrollView>
        ) : null}
        <FlashList
          ref={list}
          data={chat.messages}
          extraData={`${locale}|${theme.scheme}|${chat.thinking}`}
          keyExtractor={(item) => item.id}
          getItemType={(item) => item.role}
          drawDistance={1500}
          maintainVisibleContentPosition={{ disabled: true }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          renderItem={renderItem}
          ListEmptyComponent={
            chat.ready ? <EmptyChat title={s.emptyTitle} body={s.emptyBody} /> : null
          }
          ListFooterComponent={chat.thinking ? <Thinking label={s.thinking} /> : null}
          contentContainerStyle={{
            paddingHorizontal: theme.spacing.lg,
            paddingBottom: theme.spacing.md,
          }}
          showsVerticalScrollIndicator={false}
        />
        <View
          style={{
            paddingHorizontal: theme.spacing.lg,
            paddingTop: theme.spacing.sm,
            paddingBottom: clearance,
            gap: theme.spacing.xs,
            borderTopWidth: 1,
            borderTopColor: theme.color.border,
            backgroundColor: theme.color.bg,
          }}
        >
          <Row
            style={{
              alignItems: 'center',
              gap: theme.spacing.sm,
              borderWidth: 1.5,
              borderColor: theme.color.brand,
              borderRadius: theme.radius.pill,
              backgroundColor: theme.color.surface,
              paddingVertical: theme.spacing.xs,
              paddingStart: theme.spacing.md,
              paddingEnd: theme.spacing.xs,
            }}
          >
            <TextInput
              value={text}
              onChangeText={(v) => setText(v.slice(0, MAX))}
              maxLength={MAX}
              multiline
              editable={!chat.thinking}
              accessibilityLabel={s.placeholder}
              placeholder={s.placeholder}
              placeholderTextColor={theme.color.textFaint}
              style={{
                flex: 1,
                minHeight: 40,
                maxHeight: 120,
                fontSize: 16,
                color: theme.color.text,
                textAlignVertical: 'center',
              }}
            />
            <DictateButton compact value={text} onChange={(v) => setText(v.slice(0, MAX))} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={s.send}
              accessibilityState={{ disabled: !canSend }}
              disabled={!canSend}
              hitSlop={4}
              onPress={send}
              style={{
                width: 40,
                height: 40,
                borderRadius: theme.radius.pill,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: theme.color.brand,
                opacity: canSend ? 1 : 0.45,
              }}
            >
              <Ionicons name="arrow-up" size={iconSize.md} color={theme.color.onBrand} />
            </Pressable>
          </Row>
          {text.length >= COUNTER_FROM ? (
            <Text variant="micro" tone="muted">
              {fill(t.spendingAsk.counter, { n: text.length, max: MAX })}
            </Text>
          ) : null}
        </View>
      </KeyboardAvoidingView>
      <AiConsentSheet
        visible={chat.consent.visible}
        onAllow={chat.consent.onAllow}
        onNotNow={chat.consent.onNotNow}
      />
    </Screen>
  );
}

export default function AskScreen() {
  return (
    <PersonalGuard>
      <AskScreenBody />
    </PersonalGuard>
  );
}
