// @vitest-environment happy-dom
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CampaignPopup, campaignEligible } from '@/components/CampaignPopup';
import { cleanup, flush, mount, press } from './covA-dom';

const s = vi.hoisted(() => ({
  session: null as null | { user: { id: string; created_at: string } },
  rpc: vi.fn(),
  granted: true,
  copy: vi.fn(async (_v: string) => true),
}));

vi.mock('@/lib/auth', () => ({ useAuth: () => ({ session: s.session }) }));
vi.mock('@/lib/backend', () => ({ backend: { rpc: s.rpc } }));
vi.mock('@/lib/promptQueue', () => ({ usePromptSlot: () => s.granted }));
vi.mock('expo-clipboard', () => ({ setStringAsync: s.copy }));

const DAY = 24 * 60 * 60 * 1000;
const old = new Date(Date.now() - 30 * DAY).toISOString();

const campaign = {
  id: 'c1',
  title: 'Diwali offer',
  body: 'Half off Pro',
  cta_label: 'Claim',
  promo_code: 'WAVES50',
  ends_at: '2027-01-01',
};

function tree() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={client}>
      <CampaignPopup />
    </QueryClientProvider>
  );
}

afterEach(async () => {
  await cleanup();
  s.session = null;
  s.granted = true;
  s.rpc.mockReset();
  s.copy.mockClear();
  await AsyncStorage.removeItem('waves.campaign_shown.u1');
});

async function settle() {
  for (let i = 0; i < 5; i++) await flush(5);
}

describe('campaignEligible', () => {
  it('waits a week after sign-up and a week between showings', () => {
    const now = Date.now();
    expect(campaignEligible(undefined, null, now)).toBe(false);
    expect(campaignEligible(new Date(now - DAY).toISOString(), null, now)).toBe(false);
    expect(campaignEligible(old, null, now)).toBe(true);
    expect(campaignEligible(old, now - DAY, now)).toBe(false);
    expect(campaignEligible(old, now - 8 * DAY, now)).toBe(true);
  });
});

describe('CampaignPopup', () => {
  it('shows nothing signed out', async () => {
    const m = await mount(tree());
    await settle();
    expect(m.text()).toBe('');
    expect(s.rpc).not.toHaveBeenCalled();
  });

  it('shows the campaign, records it seen, copies the code on the CTA', async () => {
    s.session = { user: { id: 'u1', created_at: old } };
    s.rpc.mockImplementation(async (name: string) =>
      name === 'waves_my_campaign'
        ? { data: [campaign], error: null }
        : { data: null, error: null },
    );
    const m = await mount(tree());
    await settle();
    expect(m.text()).toContain('Diwali offer');
    expect(m.text()).toContain('Half off Pro');
    expect(m.text()).toContain('WAVES50');
    expect(s.rpc).toHaveBeenCalledWith('waves_campaign_seen', {
      p_campaign_id: 'c1',
      p_acted: false,
    });
    expect(await AsyncStorage.getItem('waves.campaign_shown.u1')).not.toBeNull();
    await press('Claim');
    await settle();
    expect(s.copy).toHaveBeenCalledWith('WAVES50');
    expect(s.rpc).toHaveBeenCalledWith('waves_campaign_seen', {
      p_campaign_id: 'c1',
      p_acted: true,
    });
    expect(m.text()).not.toContain('Diwali offer');
  });

  it('a campaign with no code or body offers the default CTA, and Not now closes it', async () => {
    s.session = { user: { id: 'u1', created_at: old } };
    s.rpc.mockImplementation(async (name: string) =>
      name === 'waves_my_campaign'
        ? { data: [{ ...campaign, promo_code: null, body: '', cta_label: '' }], error: null }
        : { data: null, error: null },
    );
    const m = await mount(tree());
    await settle();
    expect(m.text()).toContain('Diwali offer');
    expect(m.text()).not.toContain('WAVES50');
    await press('Not now');
    expect(m.text()).not.toContain('Diwali offer');
  });

  it('stays hidden when the fetch fails or was shown this week', async () => {
    s.session = { user: { id: 'u1', created_at: old } };
    s.rpc.mockResolvedValue({ data: null, error: { message: 'x' } });
    const m = await mount(tree());
    await settle();
    expect(m.text()).not.toContain('Diwali');
    await cleanup();

    await AsyncStorage.setItem('waves.campaign_shown.u1', String(Date.now()));
    s.rpc.mockReset();
    await mount(tree());
    await settle();
    expect(s.rpc).not.toHaveBeenCalled();
  });
});
