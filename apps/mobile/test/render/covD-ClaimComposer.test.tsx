// @vitest-environment happy-dom
import { act, createElement } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ClaimComposer, type ClaimCandidate } from '@/components/claim/ClaimComposer';

import { flush, mount, type Mounted } from './covD-mount';
import { clearBody, en, tap } from './covD-F1-util';
import { skipTapGates } from './covD-F3-util';

const s = vi.hoisted(() => ({
  share: vi.fn(async (..._a: unknown[]) => true),
  print: vi.fn(async (_h: string) => true),
  toast: vi.fn(),
  logo: null as null | { mimeType: string; base64: string },
  logoThrows: false,
  back: vi.fn(),
}));

vi.mock('@/data/personal', () => ({ todayIso: () => '2026-03-15' }));
vi.mock('@/data/api', () => ({ groupPhotoUrl: async (p: string) => `https://x/${p}` }));
vi.mock('@/lib/claim/claimGate', () => ({ canMakeClaimPdf: () => true }));
vi.mock('@/lib/claim/claimPhotos', () => ({
  claimPhotoSources: async (uris: string[]) => uris.map((u) => `data:${u}`),
}));
vi.mock('@/lib/claim/shareClaimPdf', () => ({ shareClaimPdf: s.share, printClaim: s.print }));
vi.mock('@/lib/image', () => ({
  pickLogo: async () => {
    if (s.logoThrows) throw new Error('denied');
    return s.logo;
  },
}));
vi.mock('@/lib/toast', () => ({ useToast: () => ({ show: s.toast }) }));
vi.mock('@/lib/navigation', () => ({ router: { back: s.back, push: vi.fn() } }));
vi.mock('@/lib/clearance', () => ({ useBottomClearance: () => 0 }));
vi.mock('@/lib/useOverflowAnchor', () => ({
  useOverflowAnchor: () => ({ ref: { current: null }, anchor: null, open: (f: () => void) => f() }),
}));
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
vi.mock('@/components/personal/DatePickerBlock', () => ({
  DatePickerBlock: (p: { open: boolean; onChange: (iso: string) => void; onClose: () => void }) =>
    p.open
      ? createElement(
          'div',
          null,
          createElement('button', { onClick: () => p.onChange('2026-03-01') }, 'pick-date'),
          createElement('button', { onClick: p.onClose }, 'close-date'),
        )
      : null,
}));
vi.mock('@/components/LocationPickerSheet', () => ({
  LocationPickerSheet: (p: {
    visible: boolean;
    onConfirm: (l: { name?: string; lat: number; lng: number }) => void;
  }) =>
    p.visible
      ? createElement(
          'button',
          { onClick: () => p.onConfirm({ name: ' Cafe Blue ', lat: 1, lng: 2 }) },
          'confirm-place',
        )
      : null,
}));

const c = en.claim;
const cand = (id: string, date: string, extra: Partial<ClaimCandidate> = {}): ClaimCandidate => ({
  id,
  date,
  capturedAt: `${date}T10:00:00Z`,
  description: `Item ${id}`,
  category: 'food',
  place: null,
  amount: 12345n,
  currency: 'INR',
  photoRefs: ['ref1'],
  work: true,
  ...extra,
});

const candidates = [
  cand('a', '2026-03-15'),
  cand('b', '2026-03-10', { place: 'Office', photoRefs: [] }),
  cand('c', '2026-01-02', { work: false, description: '' }),
];

let m: Mounted;
const onAddPlace = vi.fn();
const photoUris = vi.fn(async (refs: readonly string[]) => refs.map((r) => `file://${r}`));

function render(over: Partial<Parameters<typeof ClaimComposer>[0]> = {}) {
  return mount(
    <ClaimComposer
      prefsKey="personal"
      claimant="Asha"
      candidates={candidates}
      workFilter
      photoUris={photoUris}
      onAddPlace={onAddPlace}
      {...over}
    />,
  );
}

beforeEach(async () => {
  await AsyncStorage.clear?.();
  s.share.mockClear();
  s.share.mockImplementation(async () => true);
  s.print.mockClear();
  s.toast.mockClear();
  s.logo = null;
  s.logoThrows = false;
  onAddPlace.mockClear();
  photoUris.mockClear();
});
afterEach(async () => {
  vi.restoreAllMocks();
  await m?.unmount();
  clearBody();
});

describe('ClaimComposer', () => {
  it('lists work entries newest first and hides others until the switch is off', async () => {
    m = await render();
    expect(m.text()).toContain('Item a');
    expect(m.text()).toContain('Item b');
    expect(m.text()).not.toContain('food');
    expect(m.text()).toContain(c.noBill);
    const sw = m.el.querySelector<HTMLInputElement>(`[aria-label="${c.workOnly}"]`);
    expect(sw).not.toBeNull();
    await act(async () => sw!.click());
    await flush(2);
    expect(m.text()).toContain('food');
  });

  it('shows the empty card with nothing to claim', async () => {
    m = await render({ candidates: [], workFilter: false });
    expect(m.text()).toContain(c.emptyTitle);
  });

  it('a range ticks its entries; Make claim shares a PDF of them', async () => {
    m = await render();
    await tap(c.periodMonth);
    expect(m.text()).toMatch(new RegExp(c.makePdf + ' ·'));
    await tap(new RegExp(`^${c.makePdf}`));
    expect(photoUris).toHaveBeenCalled();
    expect(s.share).toHaveBeenCalledTimes(1);
    const html = s.share.mock.calls[0]![0] as string;
    expect(html).toContain('Item a');
    expect(html).toContain('Asha');
  });

  it('tapping rows adds and drops entries; a ticked row without a place asks for one', async () => {
    m = await render();
    await tap(/Item a/);
    expect(m.text()).toContain(c.addPlace);
    await tap(c.addPlace);
    await tap('confirm-place');
    expect(onAddPlace).toHaveBeenCalledWith('a', 'Cafe Blue');
    expect(m.text()).toContain('Cafe Blue');
    await tap(/Item a/);
    expect(m.text()).not.toMatch(new RegExp(c.makePdf + ' ·'));
  });

  it('all, today and week ranges, then custom dates from the picker', async () => {
    m = await render();
    await tap(c.periodAll);
    await tap(c.periodToday);
    await tap(c.periodWeek);
    await tap(new RegExp(`^${c.from} `));
    await tap('pick-date');
    await tap(new RegExp(`^${c.to} `));
    await tap('pick-date');
    await tap('close-date');
    expect(m.text()).not.toContain('pick-date');
  });

  it('prints from the menu without photos, using name and employer', async () => {
    m = await render();
    await tap(c.periodAll);
    await m.type(c.namePlaceholder, 'March trip');
    await m.type(c.employerPlaceholder, 'Acme');
    expect(await AsyncStorage.getItem('waves.claim_prefs.personal')).toContain('Acme');
    const photos = m.el.querySelector<HTMLInputElement>(`[aria-label="${c.photos}"]`);
    await act(async () => photos!.click());
    await flush(1);
    await tap(c.print);
    await tap(`menu:${c.print}`);
    expect(s.print).toHaveBeenCalled();
    const html = s.print.mock.calls[0]![0];
    expect(html).toContain('Acme');
    expect(photoUris).not.toHaveBeenCalled();
  });

  it('says so when the share cannot run, or fails', async () => {
    skipTapGates(); // before mount: the press gate keeps the Date.now it saw then
    m = await render();
    await tap(c.periodAll);
    s.share.mockImplementation(async () => false);
    await tap(new RegExp(`^${c.makePdf}`));
    expect(s.toast).toHaveBeenCalledWith(en.groupExport.updateNeeded, 'negative');
    s.share.mockImplementation(async () => {
      throw new Error('x');
    });
    s.toast.mockClear();
    await tap(new RegExp(`^${c.makePdf}`));
    expect(s.share).toHaveBeenCalledTimes(2);
    expect(s.toast).toHaveBeenCalledTimes(1);
    expect(s.toast).toHaveBeenCalledWith(expect.any(String), 'negative');
  });

  it('adds and removes a logo, and reports a picker failure', async () => {
    s.logo = { mimeType: 'image/png', base64: 'AAA' };
    m = await render();
    await tap(c.addLogo);
    expect(m.text()).toContain(c.removeLogo);
    await tap(c.removeLogo);
    expect(m.text()).toContain(c.addLogo);
    s.logoThrows = true;
    await tap(c.addLogo);
    expect(s.toast).toHaveBeenCalledWith(expect.any(String), 'negative');
  });

  it('a company claim uses the company layout and logo and remembers saved prefs', async () => {
    await AsyncStorage.setItem(
      'waves.claim_prefs.company:co1',
      JSON.stringify({ employer: 'Saved Ltd' }),
    );
    m = await render({
      prefsKey: 'company:co1',
      workFilter: false,
      companyTemplate: 'compact',
      companyLogoPath: 'logo.png',
    });
    expect(m.text()).not.toContain(c.templateClassic);
    expect(m.text()).not.toContain(c.addLogo);
    const employer = m.el.querySelector<HTMLInputElement>(`[aria-label="${c.employer}"]`);
    expect(employer?.value).toBe('Saved Ltd');
    await tap(c.periodAll);
    await tap(new RegExp(`^${c.makePdf}`));
    expect(s.share).toHaveBeenCalled();
    expect(s.share.mock.calls[0]![0]).toContain('Saved Ltd');
  });

  it('switches the layout, and back goes back', async () => {
    m = await render();
    await tap(c.templateModern);
    expect(await AsyncStorage.getItem('waves.claim_prefs.personal')).toContain('modern');
    await tap(en.common.back);
    expect(s.back).toHaveBeenCalled();
  });
});
