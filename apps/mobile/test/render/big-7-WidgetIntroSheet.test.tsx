import { describe, expect, it } from 'vitest';
import { vi } from 'vitest';
vi.mock('@waves/ui', async (load) => ({ ...(await load<typeof import('@waves/ui')>()), Sheet: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('@/lib/currency', () => ({ useDefaultCurrency: () => 'USD' }));
import WidgetIntroSheet from '@/components/widgetIntro/WidgetIntroSheet';
import { html } from './render';

describe('WidgetIntroSheet', () => {
  it('shows the widget introduction when opened', () => {
    const out = html(<WidgetIntroSheet visible mode="manual" onAdd={() => {}} onNotNow={() => {}} onNever={() => {}} onDone={() => {}} />);
    expect(out).toContain('widget');
    expect(out).toContain('Add');
  });
});
