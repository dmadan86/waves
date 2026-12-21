// @vitest-environment happy-dom
import { fireEvent, screen, within } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { installDom, mount } from '../harness';

beforeAll(installDom);

const progress = (over: Record<string, unknown> = {}) => ({
  currency: 'INR',
  capMinor: 1_000_000n,
  spentMinor: 400_000n,
  remainingMinor: 600_000n,
  ratio: 0.4,
  over: false,
  ...over,
});
const forecast = (over: Record<string, unknown>) => ({
  currency: 'INR',
  spentMinor: 1n,
  elapsedDays: 1,
  totalDays: 2,
  dailyBurnMinor: 1n,
  projectedTotalMinor: 6_500_000n,
  capMinor: 6_000_000n,
  projectedOverrunMinor: 500_000n,
  onTrack: false,
  ended: false,
  ...over,
});

async function open(props: Record<string, unknown> = {}) {
  const { TripBudgets } = await import('../../../src/components/TripBudgets');
  const handlers = { onSetOverall: vi.fn(), onSetMine: vi.fn(), onClearMine: vi.fn() };
  mount(
    <TripBudgets
      currency="INR"
      locale="en-IN"
      busy={false}
      canSetOverall
      overall={null}
      memberBudgets={[]}
      forecasts={[]}
      fairness={[]}
      nameOf={(id) => ({ m1: 'Ana', m2: 'Bo' })[id] ?? id}
      myMemberId="m1"
      {...handlers}
      {...(props as object)}
    />,
  );
  return handlers;
}
const row = (label: string) => screen.getByText(label).closest('.budget-row') as HTMLElement;

describe('TripBudgets', () => {
  it('sets an overall budget, refusing an amount that will not parse', async () => {
    const h = await open();
    const overall = row('Overall');
    fireEvent.click(within(overall).getByText('Set a budget'));
    const input = within(overall).getByPlaceholderText('Amount');
    fireEvent.change(input, { target: { value: 'lots' } });
    fireEvent.click(within(overall).getByText('Save'));
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(h.onSetOverall).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: '5000' } });
    fireEvent.click(within(overall).getByText('Save'));
    expect(h.onSetOverall).toHaveBeenCalledWith(500_000n, 'INR');
    expect(within(overall).queryByPlaceholderText('Amount')).toBeNull();
  });

  it('edits and clears my budget, sharing it, and cancels', async () => {
    const h = await open({
      overall: progress(),
      memberBudgets: [
        {
          memberId: 'm1',
          name: 'Ana',
          isMine: true,
          shared: false,
          progress: progress({ currency: 'USD', capMinor: 15000n }),
        },
        { memberId: 'm2', name: 'Bo', isMine: false, shared: true, progress: progress() },
      ],
    });
    expect(screen.getByText('Only me')).toBeTruthy();
    expect(screen.getByText('Bo')).toBeTruthy();
    const mine = row('My budget');
    fireEvent.click(within(mine).getByText('Change'));
    const input = within(mine).getByPlaceholderText('Amount') as HTMLInputElement;
    expect(input.value).toBe('150.00');
    expect(within(mine).getByText('USD')).toBeTruthy();
    fireEvent.click(within(mine).getByRole('checkbox'));
    fireEvent.change(input, { target: { value: '200' } });
    fireEvent.submit(input.closest('form')!);
    expect(h.onSetMine).toHaveBeenCalledWith(20000n, true, 'USD');
    fireEvent.click(within(mine).getByText('Clear'));
    expect(h.onClearMine).toHaveBeenCalled();
    fireEvent.click(within(mine).getByText('Change'));
    fireEvent.click(within(mine).getByText('Cancel'));
    expect(within(mine).queryByPlaceholderText('Amount')).toBeNull();

    fireEvent.click(within(row('Overall')).getByText('Clear'));
    expect(h.onSetOverall).toHaveBeenCalledWith(null, 'INR');
  });

  it('hides the overall controls from a non-admin', async () => {
    await open({ canSetOverall: false });
    expect(within(row('Overall')).queryByText('Set a budget')).toBeNull();
    expect(within(row('My budget')).getByText('Set a budget')).toBeTruthy();
  });

  it('reads the forecast and fairness from the viewer’s side', async () => {
    await open({
      forecasts: [
        forecast({}),
        forecast({ currency: 'USD', onTrack: true, projectedOverrunMinor: -10n }),
        forecast({ currency: 'EUR', onTrack: false, projectedOverrunMinor: -300n }),
      ],
      fairness: [
        {
          currency: 'INR',
          totalPaidMinor: 1n,
          members: [],
          overpayer: { member: 'm2', paidRatio: 0.62 },
          nextPayer: 'm1',
        },
        {
          currency: 'USD',
          totalPaidMinor: 1n,
          members: [],
          overpayer: { member: 'm1', paidRatio: 0.7 },
          nextPayer: 'm2',
        },
        { currency: 'EUR', totalPaidMinor: 1n, members: [], overpayer: null, nextPayer: null },
      ],
    });
    const text = document.body.textContent!;
    expect(text).toContain('On this pace');
    expect(text).toContain('On track');
    expect(text).toMatch(/5,000(\.00)? over/);
    expect(text).toContain('Bo has fronted 62% of the trip');
    expect(text).toContain('You could pick up the next one');
    expect(text).toContain('You have fronted 70% of the trip');
    expect(text).toContain('Bo could pick up the next one');
    expect(text).toContain('Everyone’s chipping in evenly');
  });
});
