import { describe, expect, it } from 'vitest';
import { vi } from 'vitest';
vi.mock('@waves/ui', async (load) => ({ ...(await load<typeof import('@waves/ui')>()), Sheet: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('@/lib/flags', () => ({ useFlagEnabled: () => false }));
vi.mock('@/lib/purchases', () => ({ purchasesAvailable: () => false }));
import { HomeCreditsSheet } from '@/components/home/HomeCreditsSheet';
import { html } from './render';

describe('HomeCreditsSheet', () => {
  it('explains when watching an ad is unavailable', () => {
    const out = html(<HomeCreditsSheet visible status={null} state={{ step: 'idle' } as never} onWatch={() => {}} onUpgrade={() => {}} onClose={() => {}} />);
    expect(out).toContain('Not now');
    expect(out).toContain('3 devices');
  });
});
