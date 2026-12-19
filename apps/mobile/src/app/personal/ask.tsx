/**
 * Ask Waves: a chat about your own money, answered on the phone first.
 *
 * Every question, free or Pro, is first read on the phone with no network
 * call: a chip carries its question, typed (or spoken) text goes through the
 * same on-device readers the voice assistant uses, and the answer is a card
 * drawn from the local ledger, mirror and records. Those answers are free. Only
 * a question the phone cannot read goes further, to the model (behind the AI
 * consent sheet), on any plan: the line under the composer says what it will
 * cost (Pro allowance or credits) before it is sent, and running out turns into
 * a top-up card. A statement can be attached (the paperclip); its digest rides
 * with every model question in the chat. The routing and every figure are pure
 * functions in `lib/ask`, tested in node.
 *
 * One chat per space: Personal, or one Family or Company group, chosen with the same
 * switcher as everywhere else. Each space has its own sessions and answers only from its
 * own data (`lib/ask/scope`); the on-device readers and the server both enforce it.
 *
 * One session per local day (per space), kept on this phone only (sealed in AsyncStorage,
 * `lib/ask/sessionStore`), never synced, the last 14 days. Opening shows
 * today's; New chat starts today over. The clock icon lists earlier days
 * (Previous sessions); one opens read-only, with nothing sent from it. A
 * household (`?space=`) asks about the group's shared spend, which only the
 * server reads, so there every question goes to the model.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  TextInput,
  View,
} from 'react-native';

import {
  Badge,
  Button,
  Chip,
  directionalIcon,
  iconSize,
  Row,
  Screen,
  Text,
  useTheme,
} from '@waves/ui';

import { AskAnswerCard } from '@/components/ask/AskAnswerCard';
import { AskSessionsSheet } from '@/components/ask/AskSessionsSheet';
import { ChatBubble } from '@/components/chat/ChatBubble';
import { ChatHeaderAction } from '@/components/chat/ChatCard';
import { AiConsentSheet } from '@/components/AiConsentSheet';
import { AskListening } from '@/components/ask/AskListening';
import { rememberAlternatives } from '@/lib/ask/heardAlternatives';
import { PersonalGuard } from '@/components/PersonalGuard';
import { SpacePill } from '@/components/SpaceSwitcher';
import { useSwitcherBonusRetry } from '@/components/personal/SwitcherBenefits';
import { ListCard, ListItem, PlainHeader } from '@/components/standard';
import { useGroups } from '@/data/hooks';
import { todayIso } from '@/data/personal';
import { useSpaceName } from '@/data/personalWealth';
import { fill, useStrings } from '@/i18n';
import { homeCreditsAction } from '@/lib/isHomeCreditsLow';
import { homeChipRequest } from '@/lib/ask/chips';
import { scopeKey } from '@/lib/ask/scope';
import { readAskDay } from '@/lib/ask/sessionStore';
import { mayAsk } from '@/lib/ask/sessions';
import { useAuth, useViewerId } from '@/lib/auth';
import type { AskChipSpec, AskMessage } from '@/lib/ask/types';
import { useAskChat } from '@/lib/ask/useAskChat';
import { useBottomClearance } from '@/lib/clearance';
import { useKeyboardOpen } from '@/lib/useKeyboardOpen';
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

function IdleChat({
  onSpeak,
  onExample,
}: {
  onSpeak: () => void;
  onExample: (text: string) => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const w = t.askWaves;
  const icons = ['cafe-outline', 'people-outline', 'help-circle-outline'] as const;
  return (
    <View style={{ alignItems: 'center', gap: theme.spacing.md, paddingTop: theme.spacing.xl }}>
      <Text variant="heading" align="center">
        {w.idleTitle}
      </Text>
      <Text tone="muted" align="center">
        {w.idleSub}
      </Text>
      <View style={{ alignSelf: 'stretch', gap: theme.spacing.xs, marginTop: theme.spacing.sm }}>
        <Text variant="caption" tone="muted">
          {w.tryExample}
        </Text>
        <ListCard>
          {w.examples.map((example, index) => (
            <ListItem
              key={example}
              leading={
                <Ionicons name={icons[index]!} size={iconSize.md} color={theme.color.textMuted} />
              }
              title={example}
              trailing={
                <Ionicons
                  name="arrow-up-outline"
                  size={iconSize.sm}
                  color={theme.color.textFaint}
                />
              }
              divider={index < w.examples.length - 1}
              onPress={() => onExample(example)}
            />
          ))}
        </ListCard>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={w.speakCta}
        onPress={onSpeak}
        style={{
          width: 64,
          height: 64,
          borderRadius: 32,
          marginTop: theme.spacing.md,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.color.brand,
        }}
      >
        <Ionicons name="mic" size={iconSize.xl} color={theme.color.onBrand} />
      </Pressable>
      <Text variant="caption" tone="muted">
        {w.speakCta}
      </Text>
    </View>
  );
}

function AskScreenBody({
  space,
  onSpace,
  primed,
}: {
  /** The chat's space: a Family or Company group id, or none for Personal. */
  space: string | undefined;
  onSpace: (space: string | undefined) => void;
  /** The route's own question (`q`, `go`, `chip`) belongs to the space the screen opened on. */
  primed: boolean;
}) {
  const theme = useTheme();
  const keyboardOpen = useKeyboardOpen();
  const clearance = useBottomClearance();
  const footPad = keyboardOpen ? theme.spacing.sm : clearance;
  const { t, locale } = useStrings();
  const s = t.askChat;
  // A switcher bonus an import left pending is asked for again here, quietly: the
  // credits line updates when it lands.
  const { isGuest } = useAuth();
  const viewerId = useViewerId();
  useSwitcherBonusRetry(viewerId, isGuest);
  // Opened from a household (`?space=`): the same question over the group's shared spend.
  const params = useLocalSearchParams<{
    q?: string;
    go?: string;
    chip?: string;
    category?: string;
    listen?: string;
  }>();
  const { q, go, chip, category, listen } = primed ? params : {};
  // `listen=1`: the floating mic opened this screen to listen at once (tap or hold).
  const [listening, setListening] = useState(listen === '1');
  const spaceName = useSpaceName(space);
  const spaceGroup = useGroups().data?.find((g) => g.id === space);
  const chat = useAskChat({ space, householdName: spaceName ?? undefined });
  // `q`: the Home card's question, carried over to continue here.
  const [text, setText] = useState(go === '1' ? '' : (q ?? '').slice(0, MAX));
  const list = useRef<FlashListRef<AskMessage>>(null);
  const [sessionsOpen, setSessionsOpen] = useState(false);
  // A past day, open to read. Nothing is sent from it.
  const [viewing, setViewing] = useState<{
    day: string;
    label: string;
    messages: AskMessage[];
  } | null>(null);
  const readOnly = viewing !== null;
  const shown = viewing ? viewing.messages : chat.messages;

  const openDay = (day: string, label: string): void => {
    setSessionsOpen(false);
    if (!viewerId) return;
    void readAskDay(viewerId, day, space).then((stored) => {
      if (stored) setViewing({ day, label, messages: stored.messages });
    });
  };
  const backToToday = (): void => setViewing(null);

  const timeLabel = useMemo(() => {
    const f = dateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' });
    return (at: number): string => f.format(new Date(at));
  }, [locale]);

  // A new message scrolls the chat to it; so does opening a day, or coming back to today.
  const count = chat.messages.length;
  const shownCount = shown.length;
  useEffect(() => {
    if (shownCount === 0) return;
    const id = setTimeout(() => list.current?.scrollToEnd({ animated: true }), 80);
    return () => clearTimeout(id);
  }, [shownCount, chat.thinking, viewing?.day]);

  // The keyboard shrinks the list from below: keep the last answer above the composer.
  useEffect(() => {
    const sub = Keyboard.addListener('keyboardDidShow', () =>
      list.current?.scrollToEnd({ animated: true }),
    );
    return () => sub.remove();
  }, []);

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

  // The spoken sentence goes into the chat as the person's message, with no Send tap.
  const sentence = (said: string, alternatives: readonly string[]): void => {
    rememberAlternatives(said, alternatives);
    setListening(false);
    void chat.ask(said.slice(0, MAX));
  };

  const send = (): void => {
    if (!mayAsk({ readOnly, thinking: chat.thinking, text })) return;
    const question = text.trim();
    setText('');
    void chat.ask(question);
  };

  // A chip on a past day's answer is asked again today, never in the past session.
  const askAgainToday = (chip: AskChipSpec): void => {
    backToToday();
    chat.askChip(chip);
  };

  const canSend = mayAsk({ readOnly, thinking: chat.thinking, text });
  const { costFor } = chat;
  const cost = useMemo(() => costFor(text), [costFor, text]);
  const v2 = t.askV2;
  // Free only: the balance, amber when low; it opens the same credits sheet as Home.
  const wallet = chat.wallet;
  const creditsAction = chat.isPaid
    ? null
    : homeCreditsAction(wallet?.credits, wallet?.costs.voice);
  const homeDash = t.homeDash;
  const creditsLabel = !creditsAction
    ? ''
    : creditsAction.labelKey === 'creditMany' || creditsAction.labelKey === 'creditOne'
      ? fill(homeDash[creditsAction.labelKey], { n: wallet?.credits ?? 0 })
      : homeDash[creditsAction.labelKey];

  const renderItem = ({ item }: { item: AskMessage }) =>
    item.role === 'question' ? (
      <ChatBubble text={item.text} time={timeLabel(item.at)} />
    ) : (
      <View style={{ gap: 2, paddingTop: theme.spacing.sm }}>
        {readOnly ? (
          // Read-only: no feedback, no ad, no paid re-export. A chip asks again today.
          <AskAnswerCard
            message={item}
            busy={chat.thinking}
            readOnly
            onChip={askAgainToday}
            onFeedback={() => undefined}
            kidsScreens={chat.kidsScreens}
          />
        ) : (
          <AskAnswerCard
            message={item}
            busy={chat.thinking}
            onChip={chat.askChip}
            inlineExpense={!space}
            onFeedback={(value) => chat.feedback(item.id, value)}
            onWatchAd={() => void chat.watchAd(item.id)}
            onAddCredits={chat.addCredits}
            onShareAgain={() => void chat.shareAgain(item.id)}
            kidsScreens={chat.kidsScreens}
          />
        )}
        <Text variant="micro" tone="muted">
          {timeLabel(item.at)}
        </Text>
      </View>
    );

  return (
    <Screen edges={[]}>
      <PlainHeader
        title={s.title}
        trailing={
          <Row style={{ alignItems: 'center', gap: theme.spacing.sm }}>
            {chat.isPaid ? (
              <Badge label={s.pro} tone="brand" />
            ) : creditsAction ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={creditsLabel}
                hitSlop={8}
                onPress={chat.addCredits}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: theme.spacing.xs,
                  borderRadius: theme.radius.pill,
                  paddingVertical: theme.spacing.xs,
                  paddingHorizontal: theme.spacing.sm,
                  backgroundColor: creditsAction.highlight
                    ? theme.color.warningSoft
                    : theme.color.brandSoft,
                }}
              >
                <Ionicons
                  name="flash-outline"
                  size={iconSize.sm}
                  color={creditsAction.highlight ? theme.color.warning : theme.color.brand}
                />
                <Text variant="caption" style={{ fontWeight: '700' }}>
                  {creditsLabel}
                </Text>
              </Pressable>
            ) : null}
            {chat.ready ? (
              <ChatHeaderAction
                icon="time-outline"
                label={t.askSessions.title}
                onPress={() => setSessionsOpen(true)}
              />
            ) : null}
            {count > 0 && !readOnly ? (
              <ChatHeaderAction icon="create-outline" label={s.newChat} onPress={chat.newChat} />
            ) : null}
          </Row>
        }
      />
      <View style={{ paddingHorizontal: theme.spacing.lg, paddingBottom: theme.spacing.xs }}>
        {/* The same switcher as every other screen; here it picks this chat's space, in place. */}
        <SpacePill
          current={space ?? 'money'}
          label={space ? (spaceName ?? t.company.tab) : t.spaces.personal}
          plain={spaceGroup?.type === 'home'}
          photoPath={spaceGroup?.type === 'company' ? spaceGroup.photo_path : null}
          onSelect={(next) => onSpace(next === 'money' || next === 'personal' ? undefined : next)}
          // One answer at a time per chat, so it always lands in its own space's session.
          locked={chat.busy}
        />
      </View>
      {listening && !readOnly ? (
        <AskListening
          groupId={space ?? null}
          onSentence={sentence}
          onCancel={() => setListening(false)}
        />
      ) : (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
          {viewing ? (
            <View
              accessibilityRole="summary"
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: theme.spacing.sm,
                marginHorizontal: theme.spacing.lg,
                marginVertical: theme.spacing.sm,
                paddingHorizontal: theme.spacing.md,
                paddingVertical: theme.spacing.sm,
                borderRadius: theme.radius.md,
                backgroundColor: theme.color.brandSoft,
              }}
            >
              <Ionicons name="time-outline" size={iconSize.sm} color={theme.color.brand} />
              <Text variant="caption" style={{ flexShrink: 1, color: theme.color.brand }}>
                {fill(t.askSessions.banner, { date: viewing.label })}
              </Text>
            </View>
          ) : chat.chips.length > 0 ? (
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
            data={shown}
            extraData={`${locale}|${theme.scheme}|${chat.thinking}|${viewing?.day ?? ''}`}
            keyExtractor={(item) => item.id}
            getItemType={(item) => item.role}
            drawDistance={1500}
            maintainVisibleContentPosition={{ disabled: true }}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            renderItem={renderItem}
            ListEmptyComponent={
              chat.ready ? (
                <IdleChat
                  onSpeak={() => setListening(true)}
                  onExample={(example) => void chat.ask(example)}
                />
              ) : null
            }
            ListFooterComponent={
              chat.thinking && !readOnly ? <Thinking label={s.thinking} /> : null
            }
            contentContainerStyle={{
              paddingHorizontal: theme.spacing.lg,
              paddingBottom: theme.spacing.md,
            }}
            showsVerticalScrollIndicator={false}
          />
          {readOnly ? (
            <View
              style={{
                paddingHorizontal: theme.spacing.lg,
                paddingTop: theme.spacing.sm,
                paddingBottom: footPad,
                borderTopWidth: 1,
                borderTopColor: theme.color.border,
                backgroundColor: theme.color.bg,
              }}
            >
              <Button
                label={t.askSessions.backToToday}
                variant="secondary"
                fullWidth
                icon={
                  <Ionicons
                    name={directionalIcon('arrow-back')}
                    size={iconSize.sm}
                    color={theme.color.text}
                  />
                }
                onPress={backToToday}
              />
            </View>
          ) : (
            <View
              style={{
                paddingHorizontal: theme.spacing.lg,
                paddingTop: theme.spacing.sm,
                paddingBottom: footPad,
                gap: theme.spacing.xs,
                borderTopWidth: 1,
                borderTopColor: theme.color.border,
                backgroundColor: theme.color.bg,
              }}
            >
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
                    {fill(v2.attachChip, { name: chat.attachment.name, n: chat.attachment.count })}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={v2.attachRemove}
                    hitSlop={10}
                    onPress={chat.removeAttachment}
                  >
                    <Ionicons name="close-circle" size={iconSize.sm} color={theme.color.brand} />
                  </Pressable>
                </Row>
              ) : null}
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
                {space ? null : (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={v2.attach}
                    hitSlop={6}
                    disabled={chat.thinking}
                    onPress={chat.attachStatement}
                    style={{ padding: theme.spacing.xs, opacity: chat.thinking ? 0.45 : 1 }}
                  >
                    <Ionicons name="attach" size={iconSize.md} color={theme.color.textMuted} />
                  </Pressable>
                )}
                <TextInput
                  value={text}
                  onChangeText={(v) => setText(v.slice(0, MAX))}
                  maxLength={MAX}
                  multiline
                  editable={!chat.thinking}
                  accessibilityLabel={s.placeholder}
                  placeholder={t.askWaves.typePlaceholder}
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
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={canSend ? s.send : t.voiceScreen.micStart}
                  accessibilityState={{ disabled: chat.thinking }}
                  disabled={chat.thinking}
                  hitSlop={4}
                  onPress={canSend ? send : () => setListening(true)}
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: theme.radius.pill,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: theme.color.brand,
                    opacity: chat.thinking ? 0.45 : 1,
                  }}
                >
                  <Ionicons
                    name={canSend ? 'arrow-up' : 'mic'}
                    size={iconSize.md}
                    color={theme.color.onBrand}
                  />
                </Pressable>
              </Row>
              {cost ? (
                <Row style={{ alignItems: 'center', gap: theme.spacing.xs }}>
                  <Ionicons
                    name="sparkles-outline"
                    size={iconSize.sm}
                    color={theme.color.textMuted}
                  />
                  <Text variant="micro" tone="muted" accessibilityLiveRegion="polite">
                    {cost}
                  </Text>
                </Row>
              ) : null}
              {text.length >= COUNTER_FROM ? (
                <Text variant="micro" tone="muted">
                  {fill(t.spendingAsk.counter, { n: text.length, max: MAX })}
                </Text>
              ) : null}
            </View>
          )}
        </KeyboardAvoidingView>
      )}
      {chat.adSheet}
      {chat.creditsSheet}
      <AskSessionsSheet
        visible={sessionsOpen}
        onClose={() => setSessionsOpen(false)}
        ownerId={viewerId}
        today={chat.day ?? ''}
        space={space}
        onOpen={openDay}
        onDeleted={(day) => {
          if (viewing && (day === null || day === viewing.day)) backToToday();
        }}
      />
      <AiConsentSheet
        visible={chat.consent.visible}
        onAllow={chat.consent.onAllow}
        onNotNow={chat.consent.onNotNow}
      />
    </Screen>
  );
}

export default function AskScreen() {
  // One chat per space: the screen opens on the space it was opened from (`?space=`, else
  // Personal) and the switcher moves it. The body is keyed by space, so a switch mounts a fresh
  // chat that reads only that space's session; an answer still on its way lands in its own.
  const { space: initial } = useLocalSearchParams<{ space?: string }>();
  const [picked, setPicked] = useState<{ space: string | undefined } | null>(null);
  // A space the person is no longer in (a removed member's old link) opens Personal instead.
  const groups = useGroups().data;
  const wanted = picked ? picked.space : initial || undefined;
  const space = wanted && groups && !groups.some((g) => g.id === wanted) ? undefined : wanted;
  return (
    <PersonalGuard>
      <AskScreenBody
        key={scopeKey(space)}
        space={space}
        onSpace={(next) => setPicked({ space: next })}
        // The route's own question belongs to the opening space and runs once, never on a return.
        primed={picked === null}
      />
    </PersonalGuard>
  );
}
