/** A campaign never meets an account in its first week, and comes at most weekly. */

import { describe, expect, it, vi } from 'vitest';

vi.mock('@waves/ui', () => ({}));
vi.mock('react-native', () => ({}));
vi.mock('expo-clipboard', () => ({}));
vi.mock('@tanstack/react-query', () => ({}));
vi.mock('@/lib/backend', () => ({}));
vi.mock('@/lib/auth', () => ({}));
vi.mock('@/i18n', () => ({}));
vi.mock('@/lib/promptQueue', () => ({}));

const { campaignEligible } = await import('../src/components/CampaignPopup');

const DAY = 24 * 60 * 60 * 1000;
const now = Date.UTC(2026, 11, 5);
const iso = (ms: number) => new Date(ms).toISOString();

describe('campaignEligible', () => {
  it('waits out the first seven days of the account', () => {
    expect(campaignEligible(iso(now - 6 * DAY), null, now)).toBe(false);
    expect(campaignEligible(iso(now - 7 * DAY), null, now)).toBe(true);
    expect(campaignEligible(undefined, null, now)).toBe(false);
  });

  it('shows at most one a week', () => {
    const old = iso(now - 30 * DAY);
    expect(campaignEligible(old, now - 3 * DAY, now)).toBe(false);
    expect(campaignEligible(old, now - 7 * DAY, now)).toBe(true);
  });
});
