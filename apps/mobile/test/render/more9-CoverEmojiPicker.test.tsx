import { createElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { CoverEmojiPicker, GroupCoverSheet } from '@/components/CoverEmojiPicker';
import { text } from './render';
vi.mock('@waves/ui', async (load) => ({
  ...(await load<typeof import('@waves/ui')>()),
  Sheet: ({ children, visible }: { children?: ReactNode; visible?: boolean }) =>
    visible ? createElement('div', null, children) : null,
}));

describe('CoverEmojiPicker visible states', () => {
  it('renders compact and controlled open picker variants', () => {
    expect(text(<CoverEmojiPicker value="🏠" compact onChange={() => {}} />)).toMatch(
      /Choose an icon/i,
    );
    const open = text(
      <CoverEmojiPicker
        value="🏠"
        color="ocean"
        open
        onOpenChange={() => {}}
        onChange={() => {}}
        onColorChange={() => {}}
      />,
    );
    expect(open).toMatch(/Choose an icon/i);
    const sheet = text(
      <GroupCoverSheet
        visible
        onClose={() => {}}
        value="🏠"
        color="ocean"
        onChange={() => {}}
        onColorChange={() => {}}
        name="Lake house"
        hasPhoto={false}
        photoStatus="locked"
        onPickPhoto={() => {}}
        onRemovePhoto={() => {}}
        onUpgrade={() => {}}
      />,
    );
    expect(sheet).toContain('Lake house');
  });
});
