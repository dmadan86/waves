import { describe, expect, it } from 'vitest';

import { inviteTypeWordKey, TYPE_ICON } from '@/components/invite/inviteCardModel';
import { InviteQr } from '@/components/invite/InviteQr';
import { SharedInviteCard } from '@/components/invite/SharedInviteCard';
import { SharedPlanCard } from '@/components/invite/SharedPlanCard';

import { html, text } from './render';

describe('invite model', () => {
  it('inviteTypeWordKey keeps the four known types and folds the rest into other', () => {
    for (const t of ['trip', 'home', 'event', 'friends']) expect(inviteTypeWordKey(t)).toBe(t);
    expect(inviteTypeWordKey('company')).toBe('other');
    expect(inviteTypeWordKey(null)).toBe('other');
    expect(inviteTypeWordKey(undefined)).toBe('other');
  });
  it('has an icon for the trip type', () => {
    expect(TYPE_ICON.trip).toBeTruthy();
  });
});

const strings = {
  scanTitle: 'Scan to join',
  or: 'or',
  joinLink: 'Join with link',
  copy: 'Copy',
  noApp: 'No app yet?',
  joinFast: 'Join fast',
  startSplitting: 'Start splitting',
};

describe('invite cards', () => {
  it('InviteQr renders inside its plate', () => {
    expect(html(<InviteQr link="https://openwaves.ai/j/abc" size={160} />)).toContain('<div');
  });

  it('SharedInviteCard shows group name, people line, link and strings', () => {
    const out = text(
      <SharedInviteCard
        groupType="trip"
        groupName="Goa 2026"
        peopleLine="Asha, Ravi and 2 more"
        faces={[
          { id: '1', name: 'Asha', ghost: false },
          { id: '2', name: 'Ravi', ghost: true },
        ]}
        link="https://openwaves.ai/j/abc"
        subtitle="Split trip costs"
        strings={strings}
      />,
    );
    for (const s of ['Goa 2026', 'Asha, Ravi and 2 more', 'Split trip costs', 'Scan to join'])
      expect(out).toContain(s);
  });

  it('SharedInviteCard copes with no people line and an unknown type', () => {
    const out = text(
      <SharedInviteCard
        groupType={null}
        groupName="Flat"
        peopleLine={null}
        faces={[]}
        link="l"
        subtitle="s"
        strings={strings}
      />,
    );
    expect(out).toContain('Flat');
  });

  it('SharedPlanCard lists rows and a recap total, and hides the QR without a link', () => {
    const base = {
      groupName: 'Goa',
      title: 'Who pays whom',
      countLabel: '2 payments',
      rows: [
        { key: 'a', sentence: 'Ravi pays Asha', amount: '₹500' },
        { key: 'b', sentence: 'Meera pays Asha', amount: '₹200' },
      ],
      scanTitle: 'Scan',
      joinLink: 'Join',
    };
    const withLink = text(
      <SharedPlanCard
        {...base}
        link="https://x"
        recap={{
          title: 'Recap',
          total: '₹700',
          rows: [{ key: 'r', label: 'Food', amount: '₹700' }],
        }}
      />,
    );
    for (const s of [
      'Who pays whom',
      '2 payments',
      'Ravi pays Asha',
      '₹500',
      'Recap',
      '₹700',
      'Food',
    ])
      expect(withLink).toContain(s);
    const bare = text(<SharedPlanCard {...base} link={null} recap={null} />);
    expect(bare).not.toContain('Recap');
    expect(bare.length).toBeLessThan(withLink.length);
  });
});
