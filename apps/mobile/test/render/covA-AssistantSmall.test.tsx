// @vitest-environment happy-dom
import { Text } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AdGateHost } from '@/components/AdGateHost';
import { AiConsentSheet, AiRobot } from '@/components/AiConsentSheet';
import { AnnotationOverlay } from '@/components/AnnotationOverlay';
import { AssistantAnswerCard, AssistantMoneyAnswer } from '@/components/AssistantAnswerCard';
import { AssistantCompleteRow } from '@/components/AssistantCompleteRow';
import { AssistantComposer } from '@/components/AssistantComposer';
import { AssistantEnter, entranceFor } from '@/components/AssistantEnter';
import { cardCollapse, checkPop, questionEnter, questionSwap } from '@/lib/assistantMotion';
import { cleanup, mount, press, type } from './covA-dom';

const h = vi.hoisted(() => ({
  register: vi.fn(() => () => undefined),
  requireAd: vi.fn(),
  push: vi.fn(),
  openPlanning: vi.fn(),
  answer: vi.fn(),
  answerFor: vi.fn(),
  gaps: vi.fn((): string[] => []),
}));

vi.mock('@/lib/useAdGate', () => ({
  useAdGate: () => ({ requireAd: h.requireAd, sheet: <Text>ad-gate-sheet</Text> }),
}));
vi.mock('@/lib/adGateBridge', () => ({ registerAdGate: h.register }));
vi.mock('@/lib/navigation', () => ({ router: { push: h.push } }));
vi.mock('@/lib/openPlanning', () => ({ openPlanning: h.openPlanning }));
vi.mock('@/lib/useAssistantAnswerer', () => ({
  useAssistantAnswerer: () => ({ answer: h.answer, answerFor: h.answerFor }),
}));
vi.mock('@/data/personal', () => ({ usePersonalLedger: () => ({ txns: [{ id: 't1' }] }) }));
vi.mock('@/lib/assistantInline', () => ({ matchingTransactions: () => [{ id: 't1' }] }));
vi.mock('@/components/assistant/inline/InlineSpendingList', () => ({
  InlineSpendingList: ({ rows }: { rows: unknown[] }) => (
    <Text>{`inline-list-${rows.length}`}</Text>
  ),
}));
vi.mock('@/components/VoiceAgentPanel', () => ({ useAgentLocalData: () => ({ groups: [] }) }));
vi.mock('@/components/VoiceFollowUps', () => ({
  VoiceFollowUps: ({ onClose }: { onClose: () => void }) => (
    <Text accessibilityRole="button" onPress={onClose}>
      follow-ups
    </Text>
  ),
}));
vi.mock('@/lib/assistantComplete', () => ({
  completeGaps: h.gaps,
  groupWriteFromRow: () => ({}),
  savedStateFromRow: () => ({}),
}));
vi.mock('@/lib/auth', () => ({ useViewerId: () => 'me' }));
vi.mock('@/lib/reducedMotion', () => ({ useReducedMotion: () => false }));

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe('AdGateHost', () => {
  it('registers the gate and draws its sheet', async () => {
    const m = await mount(<AdGateHost />);
    expect(h.register).toHaveBeenCalledWith(h.requireAd);
    expect(m.text()).toContain('ad-gate-sheet');
  });
});

describe('AiConsentSheet', () => {
  it('asks and answers both ways', async () => {
    const onAllow = vi.fn();
    const onNotNow = vi.fn();
    const m = await mount(<AiConsentSheet visible onAllow={onAllow} onNotNow={onNotNow} />);
    expect(m.text().length).toBeGreaterThan(20);
    const buttons = Array.from(document.body.querySelectorAll('[role="button"]'));
    const labels = buttons.map((b) => b.getAttribute('aria-label') ?? b.textContent);
    expect(labels.length).toBeGreaterThanOrEqual(2);
    for (const b of buttons) await press(b as HTMLElement);
    expect(onAllow).toHaveBeenCalled();
    expect(onNotNow).toHaveBeenCalled();
  });

  it('draws the robot on its own', async () => {
    const m = await mount(<AiRobot />);
    expect(m.el.querySelectorAll('div').length).toBeGreaterThan(4);
  });
});

describe('AnnotationOverlay', () => {
  const notes = {
    strokes: [{ color: '#f00', width: 0.01, points: [0.1, 0.1, 0.5, 0.5, 0.9] }],
    texts: [{ x: 0.2, y: 0.3, color: '#00f', size: 0.05, text: 'Paid half' }],
  } as never;
  it('draws nothing at zero size', async () => {
    const m = await mount(<AnnotationOverlay annotations={notes} width={0} height={10} />);
    expect(m.el.innerHTML).toBe('');
  });
  it('draws strokes and notes', async () => {
    const m = await mount(<AnnotationOverlay annotations={notes} width={200} height={100} />);
    expect(m.text()).toContain('Paid half');
  });
});

describe('AssistantComposer', () => {
  it('sends cleaned text, types, and goes back to the mic', async () => {
    const onSend = vi.fn();
    const onChange = vi.fn();
    const onMic = vi.fn();
    await mount(
      <AssistantComposer
        value="  coffee 200  "
        onChangeText={onChange}
        onSend={onSend}
        onUseMic={onMic}
      />,
    );
    await press('Send');
    expect(onSend).toHaveBeenCalledWith(expect.stringContaining('coffee 200'));
    await press('Use the mic');
    expect(onMic).toHaveBeenCalled();
    await type('Type a command or a question', 'tea');
    expect(onChange).toHaveBeenCalledWith('tea');
  });

  it('does not send while busy or empty', async () => {
    const onSend = vi.fn();
    const m = await mount(
      <AssistantComposer value="" onChangeText={vi.fn()} onSend={onSend} onUseMic={vi.fn()} busy />,
    );
    await press('Send');
    expect(onSend).not.toHaveBeenCalled();
    await m.rerender(
      <AssistantComposer value="   " onChangeText={vi.fn()} onSend={onSend} onUseMic={vi.fn()} />,
    );
    await press('Send');
    expect(onSend).not.toHaveBeenCalled();
  });
});

describe('AssistantEnter', () => {
  it('maps each entrance to its motion and plays children', async () => {
    const motions = {
      question: questionEnter,
      swap: questionSwap,
      check: checkPop,
      collapse: cardCollapse,
    } as const;
    for (const k of ['question', 'swap', 'check', 'collapse'] as const) {
      for (const reduce of [false, true]) {
        expect(entranceFor(k, reduce)).toEqual(motions[k](reduce));
      }
    }
    const m = await mount(
      <AssistantEnter kind="check" playKey={1}>
        <Text>entered</Text>
      </AssistantEnter>,
    );
    expect(m.text()).toContain('entered');
    await m.rerender(
      <AssistantEnter kind="collapse" playKey={2}>
        <Text>entered</Text>
      </AssistantEnter>,
    );
  });
});

describe('AssistantAnswerCard', () => {
  const chips = [
    { key: 'month', label: 'This month', selected: true },
    { key: 'week', label: 'This week', selected: false },
  ] as never;
  it('fires chips and the link, with the expander states', async () => {
    const onChip = vi.fn();
    const onLink = vi.fn();
    const link = { kind: 'spending', label: 'See spending', pathname: '/x', params: {} } as never;
    const m = await mount(
      <AssistantAnswerCard
        text="You spent ₹500"
        chips={chips}
        link={link}
        onChip={onChip}
        onLink={onLink}
        expanded
      >
        <Text>kids</Text>
      </AssistantAnswerCard>,
    );
    expect(m.text()).toContain('You spent ₹500');
    expect(m.text()).toContain('kids');
    await press('This week');
    expect(onChip).toHaveBeenCalled();
    await press('See spending');
    expect(onLink).toHaveBeenCalledWith(link);
    await m.rerender(
      <AssistantAnswerCard text="t" chips={[]} link={link} onChip={onChip} onLink={onLink} />,
    );
    await m.rerender(
      <AssistantAnswerCard
        text="t"
        chips={[]}
        link={link}
        onChip={onChip}
        onLink={onLink}
        expanded={false}
      />,
    );
    await m.rerender(
      <AssistantAnswerCard text="plain" chips={[]} link={null} onChip={onChip} onLink={onLink} />,
    );
    expect(m.text()).toContain('plain');
  });
});

describe('AssistantMoneyAnswer', () => {
  const chips = [
    { key: 'month', label: 'This month', selected: true },
    { key: 'week', label: 'Last week', selected: false },
  ];
  it('opens a spending list inline and changes period', async () => {
    const answer = {
      text: 'Spent ₹900',
      chips,
      link: { kind: 'spending', label: 'Show', pathname: '/s', params: { a: '1' } },
    };
    h.answer.mockReturnValue(answer);
    h.answerFor.mockReturnValue({ ...answer, text: 'Spent ₹100 last week' });
    const m = await mount(<AssistantMoneyAnswer query={{} as never} />);
    expect(m.text()).toContain('Spent ₹900');
    await press('Show');
    expect(m.text()).toContain('inline-list-1');
    await press('Last week');
    expect(m.text()).toContain('Spent ₹100 last week');
  });

  it('opens budgets through planning and other links through the router', async () => {
    const onNavigate = vi.fn();
    h.answer.mockReturnValue({
      text: 'Budget',
      chips: [],
      link: { kind: 'budget', label: 'Budgets', pathname: '/b', params: { c: 'food' } },
    });
    const m = await mount(<AssistantMoneyAnswer query={{} as never} onNavigate={onNavigate} />);
    await press('Budgets');
    expect(onNavigate).toHaveBeenCalled();
    expect(h.openPlanning).toHaveBeenCalledWith('budgets', { c: 'food' });
    await m.unmount();
    h.answer.mockReturnValue({
      text: 'Other',
      chips: [],
      link: { kind: 'group', label: 'Open', pathname: '/g', params: { id: '1' } },
    });
    await mount(<AssistantMoneyAnswer query={{} as never} />);
    await press('Open');
    expect(h.push).toHaveBeenCalledWith({ pathname: '/g', params: { id: '1' } });
  });
});

describe('AssistantCompleteRow', () => {
  const props = {
    groupId: 'g',
    expenseId: 'e',
    version: {} as never,
    hasLegacyReceipt: false,
  };
  it('hides for free users and when nothing is missing', async () => {
    h.gaps.mockReturnValue(['payment']);
    const m = await mount(<AssistantCompleteRow {...props} isPro={false} />);
    expect(m.el.innerHTML).toBe('');
    h.gaps.mockReturnValue(['other']);
    await m.rerender(<AssistantCompleteRow {...props} isPro />);
    expect(m.el.innerHTML).toBe('');
  });

  it('lists the gaps and opens the follow-ups sheet', async () => {
    h.gaps.mockReturnValue(['payment', 'place']);
    const m = await mount(<AssistantCompleteRow {...props} isPro />);
    expect(m.text()).toContain('How you paid');
    expect(m.text()).toContain('Place');
    await press('How you paid. Add');
    expect(m.text()).toContain('follow-ups');
    await press('follow-ups');
  });
});
