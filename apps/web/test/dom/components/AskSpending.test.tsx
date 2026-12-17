// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { installDom, mount } from '../harness';
const state = vi.hoisted(() => ({ enabled: false, paid: false, ask: vi.fn() }));
vi.mock('@/lib/flags', () => ({ useFlagEnabled: () => state.enabled }));
vi.mock('@/lib/plan', () => ({ usePlan: () => ({ isPaid: state.paid, loading: false }) }));
vi.mock('@/lib/meCloud', () => ({ askSpending: state.ask }));
beforeAll(installDom);
describe('AskSpending', () => {
  it('shows nothing when the flag is off, even for a Pro account', async () => {
    state.enabled = false;
    state.paid = true;
    const { AskSpending } = await import('../../../src/components/AskSpending');
    mount(<AskSpending month="2026-01" currency="INR" />);
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('submits a question and renders the answer for an enabled Pro account', async () => {
    state.enabled = true;
    state.paid = true;
    state.ask.mockResolvedValue({
      ok: true,
      answer: {
        answer: 'Dining was highest',
        facts: [{ label: 'Dining', amountMinor: '9000', currency: 'INR' }],
        subscriptions: [],
      },
    });
    const { AskSpending } = await import('../../../src/components/AskSpending');
    mount(<AskSpending month="2026-01" currency="INR" />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Where did I spend most?' } });
    fireEvent.click(screen.getByRole('button'));
    await waitFor(() =>
      expect(screen.getByTestId('ask-answer').textContent).toContain('Dining was highest'),
    );
    expect(state.ask).toHaveBeenCalledWith(
      expect.objectContaining({ question: 'Where did I spend most?', currency: 'INR' }),
    );
  });
});
