// @vitest-environment happy-dom
import { screen, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import { api, installDom, mount } from '../harness';
beforeAll(installDom);
describe('JoinFlow', () => {
  it('loads an invite preview and displays its group', async () => {
    const { JoinFlow } = await import('../../../src/components/JoinFlow');
    api.handlers.previewInvite = () => ({
      group: { id: 'g1', name: 'Goa trip', type: 'trip' },
      inviter: { display_name: 'Ana' },
      claimable: [],
    });
    mount(<JoinFlow token="token-1" />);
    await waitFor(() => expect(api.calls.length).toBeGreaterThan(0));
    expect(document.body.textContent).toContain('Goa trip');
  });
});
