// @vitest-environment happy-dom
import { screen, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import { api, installDom, mount } from '../harness';
beforeAll(installDom);
describe('SettlementProofs', () => {
  it('loads payment proof records for a party', async () => {
    const { SettlementProofs } = await import('../../../src/components/SettlementProofs');
    api.handlers.settlementProofs = () => [];
    mount(<SettlementProofs groupId="g1" settlementId="s1" isParty />);
    await waitFor(() => expect(api.calls.some((c) => c.path === 'settlementProofs')).toBe(true));
    expect(document.body.textContent).toMatch(/proof|payment/i);
  });
});
