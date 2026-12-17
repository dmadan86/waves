import { describe, expect, it, vi } from 'vitest';
import { Disc, ImportFooter, ImportHeader } from '@/components/import/ImportChrome';
import { html } from './render';

vi.mock('@/lib/auth', () => ({ useAuth: () => ({ session: null, profile: null, isGuest: true }) }));
vi.mock('@/lib/clearance', () => ({ useBottomClearance: () => 24 }));

describe('ImportChrome', () => {
  it('renders the step title and optional footer note', () => {
    const out = html(
      <>
        <ImportHeader title="Map columns" subtitle="Match your file" onBack={null} />
        <Disc icon="checkmark" fill="#eee" ink="#333" />
        <ImportFooter note="3 rows need review">
          <span>Continue</span>
        </ImportFooter>
      </>,
    );
    expect(out).toContain('Map columns');
    expect(out).toContain('3 rows need review');
    expect(out).toContain('Continue');
  });
});
