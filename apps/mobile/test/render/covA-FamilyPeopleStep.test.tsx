// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FamilyPeopleStep } from '@/components/FamilyPeopleStep';
import { cleanup, find, mount, press, type } from './covA-dom';

const s = vi.hoisted(() => ({
  user: null as null | Record<string, unknown>,
  picked: null as null | ((p: { name: string; phone: string | null }[]) => void),
  push: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({
  useAuth: () => ({ session: s.user ? { user: s.user } : null, profile: { country_code: 'IN' } }),
}));
vi.mock('@/lib/contactPickerBridge', () => ({
  requestContacts: (r: { onPicked: typeof s.picked }) => {
    s.picked = r.onPicked;
  },
}));
vi.mock('@/lib/navigation', () => ({ router: { push: s.push } }));
// The country picker asks the server which countries are off; nobody is listening here.
vi.mock('@/data/api', () => ({ disabledCountries: async () => [] }));

afterEach(async () => {
  await cleanup();
  s.user = null;
  s.picked = null;
  s.push.mockReset();
});

const verified = { id: 'u', phone: '919999900000', phone_confirmed_at: '2026-01-01' };

describe('FamilyPeopleStep', () => {
  it('asks an unverified creator to add their number first', async () => {
    const m = await mount(<FamilyPeopleStep phones={[]} onChange={vi.fn()} />);
    expect(m.text()).toContain('Who is in your family?');
    expect(m.text()).toContain('Add your phone number first');
    await press('Add my phone number');
    expect(s.push).toHaveBeenCalledWith('/settings/account?reason=family');
  });

  it('adds a typed number and clears the field', async () => {
    s.user = verified;
    const onChange = vi.fn();
    const m = await mount(<FamilyPeopleStep phones={[]} onChange={onChange} />);
    expect(m.text()).not.toContain('Add your phone number first');
    await type('Their phone number', '98765 43210');
    await press('Add');
    expect(onChange).toHaveBeenCalledWith(['+919876543210']);
  });

  it('refuses your own number and skips duplicates', async () => {
    s.user = verified;
    const onChange = vi.fn();
    const m = await mount(<FamilyPeopleStep phones={['+919876543210']} onChange={onChange} />);
    await type('Their phone number', '99999 00000');
    await press('Add');
    expect(m.text()).toContain('That is your own number.');
    expect(onChange).toHaveBeenCalledWith(['+919876543210']);
  });

  it('ignores an empty or unreadable number', async () => {
    s.user = verified;
    const onChange = vi.fn();
    await mount(<FamilyPeopleStep phones={[]} onChange={onChange} />);
    await type('Their phone number', '12');
    await press('Add');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('adds picked contacts and names the ones with no number', async () => {
    s.user = verified;
    const onChange = vi.fn();
    const m = await mount(<FamilyPeopleStep phones={[]} onChange={onChange} />);
    await press('Pick from contacts');
    expect(s.push).toHaveBeenCalledWith('/contact-picker');
    s.picked!([
      { name: 'Asha', phone: '+91 98765 11111' },
      { name: 'Ravi', phone: null },
    ]);
    await m.rerender(<FamilyPeopleStep phones={[]} onChange={onChange} />);
    expect(onChange).toHaveBeenCalledWith(['+919876511111']);
    expect(m.text()).toContain('Ravi has no phone number in your contacts.');
  });

  it('lists added numbers and removes one', async () => {
    s.user = verified;
    const onChange = vi.fn();
    await mount(
      <FamilyPeopleStep phones={['+919876543210', '+14155550100']} onChange={onChange} />,
    );
    const remove = find(/^Remove \+91/);
    expect(remove).not.toBeNull();
    await press(remove!);
    expect(onChange).toHaveBeenCalledWith(['+14155550100']);
  });
});
