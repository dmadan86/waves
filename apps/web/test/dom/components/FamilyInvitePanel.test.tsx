// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import { api, installDom, mount } from '../harness';
beforeAll(installDom);
describe('FamilyInvitePanel', () => {
  it('loads the waiting list', async () => {
    const { FamilyInvitePanel } = await import('../../../src/components/FamilyInvitePanel');
    api.handlers.groupFamilyInvites = () => [];
    api.handlers.myProfile = () => ({ country_code: 'IN' });
    mount(<FamilyInvitePanel groupId="g1" groupName="Family" />);
    await waitFor(() => expect(api.calls.some((c) => c.path === 'groupFamilyInvites')).toBe(true));
    expect(document.body.textContent).toMatch(/invite|phone|family/i);
    api.handlers.inviteFamilyByPhone = () => ({ ok: true, already_member: true, on_waves: true });
    fireEvent.change(screen.getByPlaceholderText(/phone/i), { target: { value: '9876543210' } });
    fireEvent.click(screen.getByRole('button', { name: /invite/i }));
    await waitFor(() => expect(api.calls.some((c) => c.path === 'inviteFamilyByPhone')).toBe(true));
    expect(document.body.textContent).toMatch(/already|member/i);
  });
});
