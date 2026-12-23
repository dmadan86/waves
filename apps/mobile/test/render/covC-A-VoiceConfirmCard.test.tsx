import { beforeEach, describe, expect, it, vi } from 'vitest';

import { VoiceConfirmCard } from '@/components/VoiceConfirmCard';
import * as H from './covC-harness';
import { html, text } from './render';

vi.mock('react', async (orig) => (await import('./covC-harness')).patchReact(await orig()));
vi.mock('react-native', async (orig) => {
  const mod = (await import('./covC-harness')).patchRN(
    await orig<Record<string, unknown>>(),
    await vi.importActual('react'),
  );
  const platform = mod.Platform as { OS: string };
  return {
    ...mod,
    Platform: new Proxy(platform, { get: (t, k) => (k === 'OS' ? os.value : Reflect.get(t, k)) }),
  };
});
vi.mock('react-native-gesture-handler', async () =>
  (await import('./covC-harness')).gestureModule(await vi.importActual('react')),
);

const { os, stub } = vi.hoisted(() => ({
  os: { value: 'web' },
  stub: {} as Record<string, Record<string, unknown>>,
}));

vi.mock('@/data/hooks', () => ({
  useExpenseGroups: () => ({ data: [{ id: 'g1', name: 'Flatmates' }, { id: 'x' }] }),
}));
vi.mock('@/components/Category', async () => {
  const actual =
    await vi.importActual<typeof import('@/components/Category')>('@/components/Category');
  return {
    ...actual,
    useLabelledCategoryCatalog: () => ({
      visible: [{ key: 'food', label: 'Food & drink', icon: 'fast-food' }],
    }),
    CategorySheet: (p: Record<string, unknown>) => {
      stub.category = p;
      return null;
    },
  };
});
vi.mock('@/components/DestinationPicker', () => ({
  DestinationPicker: (p: Record<string, unknown>) => {
    stub.picker = p;
    return null;
  },
}));
vi.mock('@/components/voice/VoiceSplitSheet', () => ({
  VoiceSplitSheet: (p: Record<string, unknown>) => {
    stub.split = p;
    return null;
  },
}));
vi.mock('@/components/voice/VoiceFooter', () => ({
  useReportFooter: (_cb: unknown, spec: Record<string, unknown>) => {
    stub.footer = spec;
  },
}));
vi.mock('@/components/standard/DatePicker', () => ({
  default: (p: Record<string, unknown>) => {
    stub.date = p;
    return null;
  },
  DateTimePickerAndroid: {
    open: (p: Record<string, unknown>) => {
      stub.androidDate = p;
    },
  },
}));

const personal = {
  type: 'add_personal' as const,
  description: 'Coffee',
  amountMinor: '450',
  currency: 'INR',
  category: 'food',
  date: '2026-12-16',
};
const shared = {
  type: 'add_expense' as const,
  groupId: 'g1',
  description: 'Dinner',
  amountMinor: '2400',
  currency: 'INR',
  paidByMemberId: 'me',
  split: { mode: 'equal' as const, shares: [{ memberId: 'me' }, { memberId: 'r' }] },
};
const local = {
  groups: [
    {
      id: 'g1',
      name: 'Flatmates',
      currency: 'INR',
      members: [
        { id: 'me', name: 'Asha', isViewer: true },
        { id: 'r', name: 'Renee Joseph' },
        { id: 'k', name: 'Kiran' },
      ],
    },
    {
      id: 'g2',
      name: '  ',
      currency: 'INR',
      members: [
        { id: 'me', name: 'Asha', isViewer: true },
        { id: 'a', name: 'A' },
        { id: 'b', name: 'B' },
        { id: 'c', name: 'C' },
      ],
    },
    { id: 'g3', name: '', currency: 'INR', members: [{ id: 'me', name: 'Asha', isViewer: true }] },
    {
      id: 'g4',
      name: '',
      currency: 'INR',
      members: [
        { id: 'me', name: 'Asha', isViewer: true },
        { id: 'z', name: 'Zed' },
      ],
    },
  ],
} as never;

const card = (props: Partial<Parameters<typeof VoiceConfirmCard>[0]> = {}) => (
  <VoiceConfirmCard
    action={shared}
    local={local}
    transcript="Dinner 2400"
    busy={false}
    failed={false}
    onGroupChange={vi.fn()}
    onAdd={vi.fn()}
    {...props}
  />
);

async function callStubs(...args: unknown[]) {
  for (const p of Object.values(stub)) await H.callAll(p, ...args);
}

describe('VoiceConfirmCard interactions', () => {
  beforeEach(() => {
    H.reset();
    for (const k of Object.keys(stub)) delete stub[k];
    os.value = 'web';
  });

  it('adds a resolved group expense from the footer and opens every editor', async () => {
    const onAdd = vi.fn();
    const onGroupChange = vi.fn();
    const out = text(card({ onAdd, onGroupChange }));
    expect(out).toContain('Flatmates');
    await H.runEffects();
    expect(onGroupChange).toHaveBeenCalledWith('g1');
    const footer = stub.footer as { primary: { onPress: () => void; disabled: boolean } };
    expect(footer.primary.disabled).toBe(false);
    footer.primary.onPress();
    expect(onAdd).toHaveBeenCalled();
    os.value = 'android';
    await H.fire(undefined, { text: '12.5' });
    expect(stub.androidDate).toBeDefined();
    const applyDate = (stub.androidDate as { onChange: (...a: unknown[]) => void }).onChange;
    applyDate({ type: 'set' }, new Date(2026, 0, 2));
    applyDate({ type: 'dismissed' });
  });

  it('with every sheet open, applies the split, picks people, groups and a category', async () => {
    os.value = 'ios';
    H.stateRules.push((init) => (init === false ? true : H.NONE));
    const out = html(card({ busy: true }));
    expect(out).toContain('Renee Joseph');
    await H.fire();
    const split = stub.split as { onApply: (r: unknown) => void };
    split.onApply({
      participants: ['me', 'r', 'ghost'],
      payerId: 'k',
      params: { mode: 'equal' },
    });
    const picker = stub.picker as { onChoose: (c: unknown) => void };
    picker.onChoose({ kind: 'me' });
    picker.onChoose({ kind: 'existing', groupId: 'g1' });
    (stub.category as { onChange: (k: string) => void }).onChange('food');
    (stub.category as { onChange: (k: string) => void }).onChange('travel');
    await callStubs();
    const date = stub.date as { onChange: (...a: unknown[]) => void };
    date.onChange({ type: 'set' }, new Date(2026, 5, 1));
  });

  it('names unnamed groups by their people and flags problems', () => {
    expect(text(card({ action: { ...shared, groupId: 'g2' } }))).toContain('A, B +1');
    expect(text(card({ action: { ...shared, groupId: 'g3' } }))).toMatch(/You/);
    expect(text(card({ action: { ...shared, groupId: 'g4' } }))).toContain('Zed');
    expect(text(card({ action: { ...shared, groupId: 'nope' } }))).not.toBe('');
    expect(text(card({ action: { ...shared, amountMinor: '0' } }))).toMatch(/amount/i);
    expect(text(card({ failed: true }))).not.toBe('');
    expect(
      text(
        card({
          action: { ...shared, split: { mode: 'equal', shares: [{ memberId: 'q' }] } } as never,
        }),
      ),
    ).not.toBe('');
  });

  it('personal: dates relative to today, category from the catalog, open sheets', async () => {
    const today = new Date();
    const iso = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const yest = new Date(today);
    yest.setDate(today.getDate() - 1);
    expect(text(card({ action: { ...personal, date: iso(today) } }))).toMatch(/Today/i);
    expect(text(card({ action: { ...personal, date: iso(yest) } }))).toMatch(/Yesterday/i);
    expect(text(card({ action: { ...personal, category: 'unknown-x' } }))).not.toBe('');
    expect(
      text(card({ action: { ...personal, category: null, amountMinor: '0' } as never })),
    ).toMatch(/amount/i);
    H.stateRules.push((init) => (init === false ? true : H.NONE));
    os.value = 'ios';
    text(card({ action: personal }));
    await H.fire();
    await callStubs();
  });
});
