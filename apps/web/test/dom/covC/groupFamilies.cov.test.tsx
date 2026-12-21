// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';

import { api, installDom, mount } from '../harness';
import { GROUP, MEMBERS, seedGroup } from '../fixtures';

beforeAll(installDom);

async function open() {
  const Page = (await import('../../../src/app/g/[groupId]/page')).default;
  return mount(<Page params={Promise.resolve({ groupId: 'g1' })} />);
}

const tab = (name: string) => screen.getByRole('tab', { name: new RegExp(`^${name}`) });

// Flags are read once per module load, so the family lens gets its own file.
describe('group page families', () => {
  it('groups balances by family when families are on', async () => {
    seedGroup();
    const units = { u1: { name: 'The Bs', members: ['m2', 'm3'] } };
    api.handlers.group = () => ({ ...GROUP, units, members: MEMBERS });
    api.handlers['from:feature_flags'] = () => ({
      data: [{ key: 'group_units', enabled: true, rollout_percent: 100, variants: ['on', 'on'] }],
      error: null,
    });
    await open();
    await screen.findByText('Dinner at Zeta');
    fireEvent.click(tab('Balances'));
    const family = await screen.findByText('The Bs');
    const head = family.closest('button')!;
    expect(head.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(head);
    expect(head.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(head);
    expect(head.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'By person' }));
    await waitFor(() => expect(screen.queryByText('The Bs')).toBeNull());
  });
});
