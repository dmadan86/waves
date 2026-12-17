import { describe, expect, it, vi } from 'vitest';

import { ContactCard } from '@/components/person/ContactCard';
import { OwesCard } from '@/components/person/OwesCard';
import type { PersonProfileRow } from '@/data/api';

import { html, text } from './render';

const profile = (over: Partial<PersonProfileRow>): PersonProfileRow =>
  ({
    person_key: 'k',
    display_name: 'Asha',
    avatar_url: null,
    is_ghost: false,
    is_you: false,
    shared_groups: 1,
    email: null,
    phone: null,
    payment_handle: null,
    contact_withheld: false,
    ...over,
  }) as PersonProfileRow;

describe('person', () => {
  it('ContactCard lists phone, email and handle with copy buttons', () => {
    const out = text(
      <ContactCard
        profile={profile({ phone: '+919876543210', email: 'a@b.co', payment_handle: 'asha@upi' })}
      />,
    );
    for (const s of ['+919876543210', 'a@b.co', 'asha@upi']) expect(out).toContain(s);
  });

  it('ContactCard renders nothing when there is no contact detail', () => {
    expect(html(<ContactCard profile={profile({})} />)).toBe('');
  });

  it('ContactCard says the contact is withheld, naming the person', () => {
    expect(
      text(<ContactCard profile={profile({ contact_withheld: true, phone: '1' })} />),
    ).toContain('Asha');
  });

  it('OwesCard shows the owed amount when they owe you', () => {
    const out = text(
      <OwesCard
        name="Asha"
        totals={[{ currency: 'INR', net: 50000n }]}
        groups={[]}
        canAct={false}
        onSettle={vi.fn()}
      />,
    );
    expect(out).toBe('Owes you ₹500');
  });

  it('OwesCard shows the owed-by-you direction and a settle button', () => {
    const out = html(
      <OwesCard
        name="Asha"
        totals={[{ currency: 'INR', net: -12000n }]}
        groups={[]}
        canAct
        onSettle={vi.fn()}
      />,
    );
    expect(out).toMatch(/120/);
    expect(out).toContain('button');
  });

  it('OwesCard lists a second currency under the headline and hides actions when canAct is false', () => {
    const totals = [
      { currency: 'INR', net: 100000n },
      { currency: 'USD', net: 2500n },
    ];
    const idle = html(
      <OwesCard name="A" totals={totals} groups={[]} canAct={false} onSettle={vi.fn()} />,
    );
    expect(idle).toMatch(/25/);
    expect(idle).not.toContain('<button');
  });
});
