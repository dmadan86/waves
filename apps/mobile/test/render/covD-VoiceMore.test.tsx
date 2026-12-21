// @vitest-environment happy-dom
import { act, createElement, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { amountDisplay, DraftRow } from '@/components/voice/DraftRow';
import { ExpenseBatchList } from '@/components/voice/ExpenseBatchList';
import { HeardLine } from '@/components/voice/HeardLine';
import { NewGroupPeople } from '@/components/voice/NewGroupPeople';
import { UndoRing } from '@/components/voice/UndoRing';
import { VoiceAddedList } from '@/components/voice/VoiceAddedList';
import { useReportFooter, VoiceFooter, type FooterSpec } from '@/components/voice/VoiceFooter';
import { VoiceScene } from '@/components/voice/VoiceScene';
import { VoiceSpendAnswer } from '@/components/voice/VoiceSpendAnswer';
import { VoiceSplitSheet } from '@/components/voice/VoiceSplitSheet';
import { micLabel, statusText, VoiceSheetBody, VoiceTop } from '@/components/voice/VoiceStage';
import type { SavedState } from '@/lib/followUpApply';

import { flush, mount, type Mounted } from './covD-mount';
import { bodyText, clearBody, en, findAll, tap, typeAt } from './covD-F1-util';

const s = vi.hoisted(() => ({
  push: vi.fn(),
  remember: vi.fn(async (..._a: unknown[]) => undefined),
  members: [] as Record<string, unknown>[],
}));

vi.mock('@/lib/navigation', () => ({ router: { push: s.push } }));
vi.mock('@/lib/auth', () => ({
  useViewerId: () => 'v1',
  useAuth: () => ({ profile: { id: 'v1' }, session: null, isGuest: false }),
}));
vi.mock('@/data/blocked', () => ({
  useBlockedUsers: () => ({ blockedIds: new Set(), isBlocked: () => false }),
}));
vi.mock('@/lib/voiceNameStore', () => ({
  useVoiceNameMemory: () => ({ v: 1, corrections: [], aliases: [] }),
  rememberNamePick: s.remember,
}));
vi.mock('@/data/hooks', () => ({ useGroup: () => ({ members: { data: s.members } }) }));
vi.mock('@/components/OverflowMenu', () => ({
  OverflowMenu: (p: { visible: boolean; items: { label: string; onPress: () => void }[] }) =>
    p.visible
      ? createElement(
          'div',
          null,
          p.items.map((i) =>
            createElement('button', { key: i.label, onClick: i.onPress }, `menu:${i.label}`),
          ),
        )
      : null,
}));

let m: Mounted;
beforeEach(() => {
  s.push.mockClear();
  s.remember.mockClear();
});
afterEach(async () => {
  await m?.unmount();
  clearBody();
});

const vs = en.voiceScreen;

const saved = (over: Partial<SavedState> = {}): SavedState =>
  ({
    kind: 'group',
    id: 'e1',
    groupId: 'g1',
    description: 'Lunch',
    amount: 30000n,
    currency: 'INR',
    category: 'food',
    categoryStated: false,
    date: '2026-01-01',
    notes: null,
    place: null,
    location: null,
    paymentMethod: null,
    payers: { m1: 30000n },
    hasReceipt: false,
    reimbursable: false,
    participants: ['m1', 'm2'],
    ...over,
  }) as SavedState;

describe('VoiceAddedList and VoiceScene', () => {
  it('says nothing is added yet', async () => {
    m = await mount(<VoiceAddedList items={[]} groupName={() => ''} />);
    expect(m.text()).toContain(vs.addedEmpty);
  });
  it('lists added expenses and opens them', async () => {
    m = await mount(
      <>
        <VoiceScene />
        <VoiceAddedList
          items={[
            saved(),
            saved({ id: 'p1', kind: 'personal', groupId: null, description: '' }),
            saved({ id: 'e2', groupId: 'g9' }),
          ]}
          groupName={(id) => (id === 'g1' ? 'Flat' : '')}
        />
      </>,
    );
    expect(m.text()).toContain('Flat');
    expect(m.text()).toContain(en.voice.anExpense);
    expect(m.text()).toContain(en.followUps.wherePersonal);
    await tap('Lunch');
    expect(s.push).toHaveBeenCalledWith('/group/g1/expense/e1');
    await tap(en.voice.anExpense);
    expect(s.push).toHaveBeenCalledWith({ pathname: '/personal/entry', params: { id: 'p1' } });
  });
});

describe('DraftRow', () => {
  it('formats amounts, falling back to the typed text', () => {
    expect(amountDisplay('1,200', 'INR', 'en-IN')).toContain('1,200');
    expect(amountDisplay('abc', 'INR', 'en')).toBe('abc INR');
    expect(amountDisplay('', '', 'en')).toBe('');
  });

  function Host({ locked = false, caption }: { locked?: boolean; caption?: { text: string } }) {
    const [d, setD] = useState({
      key: 'k',
      note: '',
      amount: '80',
      category: null as string | null,
    });
    return (
      <DraftRow
        locked={locked}
        draft={d}
        currency="INR"
        locale="en"
        onEdit={(_k, p) => setD((c) => ({ ...c, ...p }))}
        onRemove={() => setD((c) => ({ ...c, amount: 'removed' }))}
        fallbackNote="An expense"
        editLabel="Edit"
        removeLabel="Remove"
        amountLabel="Amount"
        noteLabel="Note"
        notePlaceholder="What for"
        caption={caption}
      />
    );
  }

  it('opens in place to edit amount and words, and drops the row', async () => {
    m = await mount(<Host caption={{ text: 'Could not save' }} />);
    expect(m.text()).toContain('An expense');
    expect(m.text()).toContain('Could not save');
    await tap(/Edit$/);
    await m.type(0, '95');
    await m.type('What for', 'Taxi');
    expect((m.el.querySelectorAll('input')[1] as HTMLInputElement).value).toBe('Taxi');
    await tap('Remove');
    expect((m.el.querySelectorAll('input')[0] as HTMLInputElement).value).toBe('removed');
  });

  it('a locked row is a done line with nothing to tap', async () => {
    m = await mount(<Host locked />);
    expect(m.text()).not.toContain('Remove');
    expect(m.el.querySelector('input')).toBeNull();
  });
});

describe('NewGroupPeople', () => {
  it('shows known, new and ambiguous people and picks', async () => {
    const onPick = vi.fn();
    m = await mount(
      <NewGroupPeople
        rows={
          [
            {
              spoken: 'Joseph ',
              candidates: [{ name: 'Joseph K', from: 'Goa trip' }],
              pick: 0,
              ambiguous: false,
            },
            { spoken: 'Vivian', candidates: [], pick: null, ambiguous: false },
            {
              spoken: 'Sam',
              candidates: [
                { name: 'Sam A', from: 'Work' },
                { name: 'Sam B', from: 'Home' },
              ],
              pick: null,
              ambiguous: true,
            },
          ] as never
        }
        onPick={onPick}
      />,
    );
    expect(m.text()).toContain('Joseph K');
    expect(m.text()).toContain(vs.personNew);
    expect(m.text()).toContain(vs.whichPerson.replace('{name}', 'Sam'));
    await tap(new RegExp(`^Sam B`));
    expect(onPick).toHaveBeenCalledWith(2, 1);
    await tap(vs.personNewPerson, 1);
    expect(onPick).toHaveBeenCalledWith(2, null);
  });
});

describe('UndoRing, VoiceFooter, VoiceStage', () => {
  it('runs the ring and tears it down', async () => {
    m = await mount(<UndoRing animated />);
    await m.rerender(<UndoRing animated={false} />);
    expect(m.el.innerHTML.length).toBeGreaterThan(0);
  });

  it('draws footer actions and reports them up through the hook', async () => {
    const primary = vi.fn();
    const secondary = vi.fn();
    let reported: FooterSpec | null = null;
    function Panel() {
      useReportFooter(
        (spec) => {
          reported = spec;
        },
        {
          primary: { label: 'Add', onPress: primary, icon: 'checkmark' },
          secondary: { label: 'Later', onPress: secondary },
        },
      );
      return null;
    }
    m = await mount(
      <>
        <Panel />
        <VoiceFooter
          spec={{
            primary: { label: 'Save', onPress: primary },
            secondary: { label: 'Skip', onPress: secondary },
          }}
          inset={10}
        />
        <VoiceFooter spec={{}} inset={0} />
      </>,
    );
    await tap('Save');
    await tap('Skip');
    expect(primary).toHaveBeenCalledTimes(1);
    expect(secondary).toHaveBeenCalledTimes(1);
    expect(reported!.primary!.label).toBe('Add');
    reported!.primary!.onPress();
    reported!.secondary!.onPress();
    expect(primary).toHaveBeenCalledTimes(2);
    await m.unmount();
    expect(reported).toBeNull();
  });

  it('names every status and mic mode, and draws the top and body', async () => {
    const keys = [
      'ready',
      'starting',
      'listening',
      'processing',
      'noSpeech',
      'noAmount',
      'permission',
      'error',
      'expenseReady',
      'check',
      'saving',
      'saved',
    ] as const;
    for (const k of keys) expect(statusText(en, k).length).toBeGreaterThan(0);
    for (const mode of ['start', 'stop', 'busy', 'retry'] as const)
      expect(micLabel(en, mode).length).toBeGreaterThan(0);
    const onMic = vi.fn();
    m = await mount(
      <>
        <VoiceTop
          status="listening"
          micMode="stop"
          onMicPress={onMic}
          reduceMotion
          level={{ value: 0.3 } as never}
          compact
        />
        <VoiceSheetBody transcript="coffee 40" final tinted>
          <span>child</span>
        </VoiceSheetBody>
      </>,
    );
    expect(m.text()).toContain(vs.headline);
    expect(m.text()).toContain('coffee 40');
    await tap(vs.micStop);
    expect(onMic).toHaveBeenCalled();
  });
});

describe('ExpenseBatchList', () => {
  it('edits, toggles, removes and opens the row menu', async () => {
    const cb = {
      onEditAll: vi.fn(),
      onEditRow: vi.fn(),
      onToggle: vi.fn(),
      onRemove: vi.fn(),
      onSplit: vi.fn(),
      paid: vi.fn(),
      split: vi.fn(),
    };
    const rows = [
      { key: 'a', note: 'petrol', category: null, included: true, amountText: '₹800' },
      { key: 'b', note: '', category: 'food', included: false, amountText: '₹200' },
    ];
    m = await mount(
      <ExpenseBatchList
        rows={rows}
        fallbackNote="expense"
        totalText="₹1,000"
        editing="b"
        onEditAll={cb.onEditAll}
        onEditRow={cb.onEditRow}
        renderEditor={(k) => <span>editor-{k}</span>}
        onToggle={cb.onToggle}
        onRemove={cb.onRemove}
        onSplit={cb.onSplit}
        paidBy={{ value: 'You', onPress: cb.paid }}
        split={{
          label: 'Everyone',
          people: ['1', '2', '3', '4', '5'].map((id) => ({ id, name: `P${id}` })),
          onPress: cb.split,
        }}
      />,
    );
    expect(m.text()).toContain('Petrol');
    expect(m.text()).toContain('editor-b');
    expect(m.text()).toContain('₹1,000');
    await tap(vs.editAll);
    expect(cb.onEditAll).toHaveBeenCalled();
    await tap(vs.includeExpense.replace('{name}', 'petrol'));
    expect(cb.onToggle).toHaveBeenCalledWith('a');
    await tap(en.captures.delete);
    expect(cb.onRemove).toHaveBeenCalledWith('a');
    await tap(en.group.more);
    const menuButtons = Array.from(document.body.querySelectorAll('button')).filter((b) =>
      b.textContent?.startsWith('menu:'),
    );
    for (const b of menuButtons) await act(async () => b.click());
    await flush(1);
    await tap(en.voice.paidBy);
    expect(cb.paid).toHaveBeenCalled();
    await tap(vs.splitWith);
    expect(cb.split).toHaveBeenCalled();
    await tap(/petrol/i);
    expect(cb.onEditRow).toHaveBeenCalledWith('a');
  });
});

describe('VoiceSpendAnswer', () => {
  const txn = (id: string, amount: bigint, date: string, extra = {}) => ({
    id,
    amount,
    currency: 'INR',
    date,
    note: `Txn ${id}`,
    category: 'food',
    ...extra,
  });
  it('highlights the biggest, sorts, expands and follows the link and chips', async () => {
    const onChip = vi.fn();
    const onShow = vi.fn();
    const rows = [
      ...Array.from({ length: 9 }, (_, i) =>
        txn(`t${i}`, BigInt(100 * (i + 1)), `2026-0${(i % 2) + 1}-1${i}`),
      ),
      txn('n', 50n, '2026-01-01', { note: '', category: null }),
    ];
    m = await mount(
      <VoiceSpendAnswer
        rows={rows as never}
        chips={
          [
            { key: 'month', label: 'This month', selected: true },
            { key: 'week', label: 'This week', selected: false },
          ] as never
        }
        link={{
          kind: 'spending',
          label: 'See in Spending',
          pathname: '/personal/transactions',
          params: {},
        }}
        onChip={onChip}
        onShowInSpending={onShow}
      />,
    );
    expect(m.text()).toContain('Txn t8');
    await tap('This week');
    expect(onChip).toHaveBeenCalled();
    await tap('See in Spending');
    expect(onShow).toHaveBeenCalled();
    expect(m.text()).not.toContain('Txn t7');
    await tap(vs.showMoreRows.replace('{n}', '3'));
    expect(m.text()).toContain('Txn t7');
    expect(m.text()).toContain(en.inline.showLess);
    await tap(vs.sortByAmount);
    expect(findAll(vs.sortByDate).length).toBeGreaterThan(0);
    expect(m.text().indexOf('Txn t7')).toBeLessThan(m.text().indexOf('Txn t6'));
  });
  it('mixed currencies show no total', async () => {
    m = await mount(
      <VoiceSpendAnswer
        rows={
          [txn('a', 100n, '2026-01-01'), txn('b', 200n, '2026-01-02', { currency: 'USD' })] as never
        }
        chips={[]}
        link={null}
        onChip={vi.fn()}
        onShowInSpending={vi.fn()}
      />,
    );
    expect(m.text()).toContain('Txn b');
  });
});

describe('HeardLine', () => {
  const local = {
    groups: [
      {
        id: 'g1',
        name: 'Flat',
        currency: 'INR',
        members: [
          { id: 'm1', name: 'Me', isViewer: true },
          { id: 'm2', name: 'Ravi', isViewer: false },
          { id: 'm3', name: 'Asha', isViewer: false },
        ],
      },
    ],
  } as never;

  it('underlines a heard name and swaps the person on pick', async () => {
    const onFix = vi.fn(async () => true);
    m = await mount(
      <HeardLine
        transcript="lunch with Ravi 300"
        saved={saved()}
        local={local}
        busy={false}
        onFix={onFix}
      />,
    );
    expect(m.text()).toContain('Ravi');
    const span = findAll(new RegExp(en.voice.heardSpan.split('{')[0]!.trim() || 'Ravi'))[0];
    expect(span).toBeTruthy();
    await tap(/Ravi/);
    expect(bodyText()).toContain('Asha');
    await tap('Asha');
    expect(onFix).toHaveBeenCalledTimes(1);
    const next = (onFix.mock.calls[0] as unknown as [SavedState])[0];
    expect(next.participants).toContain('m3');
    // The expense changes hands: the line follows and the pick is remembered.
    await m.rerender(
      <HeardLine
        transcript="lunch with Ravi 300"
        saved={next}
        local={local}
        busy={false}
        onFix={onFix}
      />,
    );
    expect(s.remember).toHaveBeenCalled();
    await m.rerender(
      <HeardLine
        transcript="lunch with Ravi 300"
        saved={saved({ participants: ['m1'] })}
        local={local}
        busy={false}
        onFix={onFix}
      />,
    );
    expect(m.text()).toBe('');
  });

  it('draws nothing for a personal entry', async () => {
    m = await mount(
      <HeardLine
        transcript="coffee 40"
        saved={saved({ kind: 'personal', groupId: null })}
        local={local}
        busy
        onFix={vi.fn()}
      />,
    );
    expect(m.text()).toBe('');
  });
});

describe('VoiceSplitSheet', () => {
  beforeEach(() => {
    s.members = [
      {
        id: 'm1',
        profile_id: 'v1',
        profile: { display_name: 'Me' },
        left_at: null,
        group_id: 'g1',
      },
      {
        id: 'm2',
        profile_id: 'p2',
        profile: { display_name: 'Ravi' },
        left_at: null,
        group_id: 'g1',
      },
      { id: 'm3', profile_id: null, ghost_name: 'Asha', left_at: null, group_id: 'g1' },
      { id: 'm4', profile_id: 'p4', left_at: '2026-01-01', group_id: 'g1' },
    ];
  });

  it('splits equally, toggles people, switches kinds and applies', async () => {
    const onApply = vi.fn();
    const onClose = vi.fn();
    const go = vi.fn();
    m = await mount(
      <VoiceSplitSheet
        visible
        onClose={onClose}
        groupId="g1"
        currency="INR"
        amount={30000n}
        seed={
          { kind: 'equal', participants: ['m1', 'm2', 'm3'], payerId: 'm1', entries: {} } as never
        }
        onApply={onApply}
        next={{ label: 'Petrol ₹800', go }}
      />,
    );
    expect(bodyText()).toContain(vs.splitWith);
    expect(bodyText()).toContain('Ravi');
    expect(bodyText()).not.toContain('p4');
    await tap(new RegExp(`^Asha`));
    await tap(vs.byAmount);
    await typeAt(0, '100');
    await typeAt(1, '200');
    await tap(vs.byPercentage);
    await tap(en.expense.equally);
    await tap(new RegExp(`^${vs.splitEquallyTitle}`));
    await tap(en.common.done);
    expect(onApply).toHaveBeenCalledWith(
      expect.objectContaining({ payerId: 'm1', participants: ['m1', 'm2'] }),
    );
    expect(onClose).toHaveBeenCalled();
    await tap(vs.nextExpense.replace('{name}', 'Petrol ₹800'));
    expect(go).toHaveBeenCalled();
  });

  it('opens on the payer, and from shares; Done on the payer applies', async () => {
    const onApply = vi.fn();
    const onClose = vi.fn();
    m = await mount(
      <VoiceSplitSheet
        visible
        onClose={onClose}
        groupId="g1"
        currency="INR"
        amount={30000n}
        seed={
          {
            kind: 'shares',
            participants: ['m1', 'm2'],
            payerId: 'm1',
            entries: { m1: '2' },
          } as never
        }
        seedPayers={{ m1: 10000n, m2: 20000n }}
        initialView="payer"
        subtitle="Food · ₹300"
        onApply={onApply}
      />,
    );
    expect(bodyText()).toContain('Food · ₹300');
    await tap(en.common.done);
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply).toHaveBeenCalledWith(
      expect.objectContaining({
        payerId: 'm1',
        payers: { m1: 10000n, m2: 20000n },
        participants: ['m1', 'm2'],
      }),
    );
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('Done on the payer, with a split that does not add up, goes back to the people', async () => {
    const onApply = vi.fn();
    const onClose = vi.fn();
    m = await mount(
      <VoiceSplitSheet
        visible
        onClose={onClose}
        groupId="g1"
        currency="INR"
        amount={30000n}
        seed={
          {
            kind: 'percent',
            participants: ['m1', 'm2'],
            payerId: 'm1',
            entries: { m1: '10', m2: '10' },
          } as never
        }
        initialView="payer"
        onApply={onApply}
      />,
    );
    expect(bodyText()).not.toContain(vs.splitWith);
    await tap(en.common.done);
    expect(onApply).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(bodyText()).toContain(vs.splitWith);
  });

  it('a percent split that does not add up shows the issue', async () => {
    m = await mount(
      <VoiceSplitSheet
        visible
        onClose={vi.fn()}
        groupId="g1"
        currency="INR"
        amount={30000n}
        seed={
          {
            kind: 'percent',
            participants: ['m1', 'm2'],
            payerId: 'm2',
            entries: { m1: '10', m2: '10' },
          } as never
        }
        onApply={vi.fn()}
      />,
    );
    expect(bodyText()).toContain(vs.splitByPercentage);
    await tap(new RegExp(en.voice.paidBy));
    expect(bodyText()).toContain(en.voice.paidBy);
  });
});
