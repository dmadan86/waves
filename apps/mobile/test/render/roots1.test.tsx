import { describe, expect, it, vi } from 'vitest';

import { EmptyStateCta } from '@/components/EmptyStateCta';
import { GROUP_MARK_IDS, EMOJI_FOR_MARK, GroupMark, markForEmoji } from '@/components/GroupMark';
import { InfoRowsCard } from '@/components/InfoRowsCard';
import { LegalLine } from '@/components/LegalLine';
import { ModalNotice } from '@/components/ModalNotice';
import { newInk, newTint, NewDot, NewPill } from '@/components/NewMark';
import { PendingMark } from '@/components/PendingMark';

import { html, text } from './render';

const noop = () => {};

describe('GroupMark', () => {
  it('maps every mark id back from its emoji, ignoring the variation selector', () => {
    for (const id of GROUP_MARK_IDS) expect(markForEmoji(EMOJI_FOR_MARK[id])).toBe(id);
    expect(markForEmoji(`${EMOJI_FOR_MARK[GROUP_MARK_IDS[0]]}️`)).toBe(GROUP_MARK_IDS[0]);
  });
  it('returns null for empty or unknown emoji', () => {
    expect(markForEmoji(null)).toBeNull();
    expect(markForEmoji('')).toBeNull();
    expect(markForEmoji('zzz')).toBeNull();
  });
  it('draws an svg for each known emoji and falls back to the emoji text otherwise', () => {
    for (const id of GROUP_MARK_IDS)
      expect(html(<GroupMark emoji={EMOJI_FOR_MARK[id]} color="#123456" />)).not.toBe('');
    expect(text(<GroupMark emoji="🦄" />)).toContain('🦄');
  });
});

describe('NewMark / PendingMark', () => {
  it('picks different tints and inks per scheme', () => {
    expect(newTint('dark')).not.toBe(newTint('light'));
    expect(newInk('dark')).not.toBe(newInk('light'));
  });
  it('NewPill prints its label; NewDot is a bare hidden dot', () => {
    expect(text(<NewPill label="New" />)).toBe('New');
    expect(text(<NewPill label="New" onDark />)).toBe('New');
    expect(html(<NewDot />)).toContain('<div');
  });
  it('PendingMark labels itself "not sent yet"', () => {
    expect(html(<PendingMark size={20} />)).toContain('Not sent yet');
  });
});

describe('cards and notices', () => {
  it('InfoRowsCard prints a title and body per row', () => {
    const rows = [
      { icon: 'lock-closed', tint: 'sky', title: 'Private', body: 'Only you see it' },
      { icon: 'cloud', tint: 'mint', title: 'Synced', body: 'Across phones' },
    ] as const;
    const out = text(<InfoRowsCard rows={rows} connected />);
    for (const s of ['Private', 'Only you see it', 'Synced', 'Across phones'])
      expect(out).toContain(s);
  });

  it('ModalNotice draws nothing for a null message and the message otherwise', () => {
    expect(html(<ModalNotice message={null} onDismiss={noop} />)).toBe('');
    expect(text(<ModalNotice message="No network" onDismiss={noop} offset={12} />)).toContain(
      'No network',
    );
  });

  it('EmptyStateCta shows title, body, action and optional secondary link', () => {
    const base = text(
      <EmptyStateCta title="No expenses" body="Add the first" action="Add expense" onAdd={noop} />,
    );
    for (const s of ['No expenses', 'Add the first', 'Add expense']) expect(base).toContain(s);
    const withSecondary = text(
      <EmptyStateCta
        title="t"
        body="b"
        action="a"
        onAdd={noop}
        secondary={{ label: 'Import instead', onPress: vi.fn() }}
        compact
      />,
    );
    expect(withSecondary).toContain('Import instead');
    expect(base).not.toContain('Import instead');
  });

  it('LegalLine links both documents', () => {
    const out = html(<LegalLine />);
    expect(out).toMatch(/Terms/i);
    expect(out).toMatch(/Privacy/i);
  });
});
