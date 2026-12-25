/**
 * The voice screen speaks in Ask Waves' chat look: the same bubble for what the
 * person said, the same answer card for Waves' reply (with a warning label row
 * for a question that holds the step up), Ask's chips for the answers, and
 * Ask's header. The shared pieces live in components/chat and both screens use
 * them, so neither keeps its own copy.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { findAll, renderHook, textOf, type FakeElement } from './support/fakeReact';
import { STRINGS_BY_LANGUAGE } from '../src/i18n';
import { ChatBubble } from '@/components/chat/ChatBubble';
import { ChatCard, ChatHeaderAction } from '@/components/chat/ChatCard';
import { ReviewQuestionCard } from '@/components/voice/ReviewQuestion';
import { StageStrip } from '@/components/voice/StageStrip';

vi.mock('react', async () => (await import('./support/fakeReact')).reactModule());
vi.mock('react/jsx-runtime', async () => (await import('./support/fakeReact')).jsxModule());
vi.mock('react-native', () => ({ View: 'View', Text: 'Text', Pressable: 'Pressable' }));
vi.mock('@expo/vector-icons/Ionicons', () => ({ default: 'Ionicons' }));
vi.mock('@waves/ui', () => ({
  Text: 'Text',
  Row: 'Row',
  Chip: 'Chip',
  iconSize: { xs: 12, sm: 16, md: 20, base: 24, lg: 28, xl: 32 },
  useTheme: () => ({
    spacing: { xs: 4, sm: 8, md: 12, lg: 16 },
    radius: { sm: 6, md: 8, lg: 12, xl: 20, pill: 99 },
    scheme: 'light',
    color: new Proxy({}, { get: (_target, key) => `color:${String(key)}` }),
  }),
}));
vi.mock('expo-localization', () => ({ getLocales: () => [{ languageCode: 'en' }] }));
vi.mock('@/i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/i18n')>();
  return { ...actual, useStrings: () => ({ locale: 'en-IN', t: actual.STRINGS_BY_LANGUAGE.en }) };
});

const en = STRINGS_BY_LANGUAGE.en;
const nodes = (tree: unknown, type: unknown) => findAll(tree, (n) => n.type === type);
const render = <T>(fn: () => T): T => renderHook(fn).result.current;
const styleOf = (node: FakeElement, pressed = false): Record<string, unknown> => {
  const style = node.props.style;
  return (typeof style === 'function' ? style({ pressed }) : style) as Record<string, unknown>;
};
const src = (path: string): string => readFileSync(join(__dirname, '../src', path), 'utf8');

beforeEach(() => vi.clearAllMocks());

describe('the chat bubble', () => {
  it('VL-01: is the brand bubble at the end side with its time under it', () => {
    const tree = render(() => ChatBubble({ text: 'Coffee 80', time: '9:41' }));
    const bubble = nodes(tree, 'View')[1];
    expect(styleOf(bubble)).toMatchObject({
      alignSelf: 'flex-end',
      backgroundColor: 'color:brand',
      borderBottomEndRadius: 6,
    });
    expect(textOf(tree)).toBe('Coffee 809:41');
    expect(nodes(tree, 'Pressable')).toHaveLength(0);
  });

  it('VL-02: with onEdit it is one labelled button with a pencil', () => {
    const onEdit = vi.fn();
    const tree = render(() =>
      ChatBubble({ text: ' Lunch 200 ', onEdit, editLabel: en.voiceScreen.editHeard }),
    );
    const [button] = nodes(tree, 'Pressable');
    expect(button.props.accessibilityRole).toBe('button');
    expect(button.props.accessibilityLabel).toBe(`${en.voiceScreen.editHeard}: Lunch 200`);
    expect(styleOf(button)).toMatchObject({ alignSelf: 'flex-end', opacity: 1 });
    expect(nodes(tree, 'Ionicons')[0].props.name).toBe('create-outline');
    (button.props.onPress as () => void)();
    expect(onEdit).toHaveBeenCalledTimes(1);
  });

  it('VL-03: draws nothing for no words', () => {
    expect(render(() => ChatBubble({ text: '   ', time: '9:41' }))).toBeNull();
  });
});

describe('the answer card', () => {
  it('VL-04: is the surface card with its first corner squared off, and polite', () => {
    const tree = render(() => ChatCard({ children: 'Hi' }));
    expect(tree).toMatchObject({ type: 'View' });
    const card = tree as unknown as FakeElement;
    expect(card.props.accessibilityLiveRegion).toBe('polite');
    expect(styleOf(card)).toMatchObject({
      backgroundColor: 'color:surface',
      borderRadius: 12,
      borderTopStartRadius: 6,
      borderWidth: 1,
    });
  });

  it('VL-05: the header action is a labelled plain icon button', () => {
    const onPress = vi.fn();
    const tree = render(() =>
      ChatHeaderAction({ icon: 'keypad-outline', label: 'Type instead', onPress }),
    ) as unknown as FakeElement;
    expect(tree.props).toMatchObject({
      accessibilityRole: 'button',
      accessibilityLabel: 'Type instead',
    });
    (tree.props.onPress as () => void)();
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('the review question', () => {
  it('VL-06: is an alert answer card with a warning label and Ask chips that answer on tap', () => {
    const onSelect = vi.fn();
    const onAction = vi.fn();
    const tree = render(() =>
      ReviewQuestionCard({
        title: 'No group called “Goa”. Choose one.',
        options: [
          { key: 'g1', label: 'Goa trip' },
          { key: 'g2', label: 'Flat' },
        ],
        onSelect,
        action: { label: en.voice.chooseGroup, onPress: onAction },
      }),
    ) as unknown as FakeElement;
    expect(tree.props.accessibilityRole).toBe('alert');
    expect(tree.props.label).toMatchObject({ text: en.voiceScreen.statusCheck, tone: 'warning' });
    const chips = nodes(tree, 'Chip');
    expect(chips.map((c) => c.props.label)).toEqual(['Goa trip', 'Flat', en.voice.chooseGroup]);
    expect(chips.every((c) => c.props.onCard === true && !c.props.selected)).toBe(true);
    (chips[1].props.onPress as () => void)();
    expect(onSelect).toHaveBeenCalledWith('g2');
    (chips[2].props.onPress as () => void)();
    expect(onAction).toHaveBeenCalledTimes(1);
  });
});

describe('Speak | Done', () => {
  it('VL-07: is Ask chips with exactly one selected, and the count from two', () => {
    const onTab = vi.fn();
    const speak = nodes(
      render(() => StageStrip({ tab: 'speak', onTab, count: 1 })),
      'Chip',
    );
    expect(speak.map((c) => [c.props.label, c.props.selected])).toEqual([
      [en.voiceScreen.stripSpeak, true],
      [en.voiceScreen.stripAdded, false],
    ]);
    const done = nodes(
      render(() => StageStrip({ tab: 'added', onTab, count: 3 })),
      'Chip',
    );
    expect(done.map((c) => [c.props.label, c.props.selected])).toEqual([
      [en.voiceScreen.stripSpeak, false],
      [`${en.voiceScreen.stripAdded} · 3`, true],
    ]);
    (done[0].props.onPress as () => void)();
    expect(onTab).toHaveBeenCalledWith('speak');
    const kept = nodes(
      render(() => StageStrip({ tab: 'speak', onTab, count: 0, kept: true })),
      'Chip',
    );
    expect(kept[1].props.label).toBe(en.voiceScreen.stripSaved);
  });
});

describe('wiring', () => {
  const voice = src('app/voice-assistant.tsx');
  const ask = src('app/personal/ask.tsx');

  it('VL-08: both screens draw the person’s words with the one shared bubble', () => {
    expect(ask).toContain('<ChatBubble text={item.text} time={timeLabel(item.at)} />');
    expect(voice).toContain('<ChatBubble');
    expect(voice).toContain('editLabel={t.voiceScreen.editHeard}');
    expect(src('components/ask/AskAnswerCard.tsx')).toContain('<ChatCard');
  });

  it('VL-09: the voice screen wears the Tell Waves header: title, restart and a round close', () => {
    expect(voice).toContain('<TellHeader');
    expect(voice).toContain('t.askWaves.tellTitle');
    expect(voice).toContain('onClose={dismiss}');
    expect(voice).not.toContain('VoiceHeader');
    expect(src('components/voice/VoiceStage.tsx')).not.toContain('export function VoiceHeader');
  });

  it('VL-10: Waves’ replies are chat cards, not the old warning panel', () => {
    expect(src('components/voice/ReviewQuestion.tsx')).not.toContain('warningSoft');
    expect(src('components/VoiceClarifyCard.tsx')).toContain('<ChatCard');
    expect(src('components/VoiceClarifyCard.tsx')).toContain('<Chip');
    expect(src('components/VoiceConfirmCard.tsx')).toContain('chatCardStyle(theme)');
    expect(src('components/voice/ExpensePreviewCard.tsx')).toContain('chatCardStyle(theme)');
  });
});
