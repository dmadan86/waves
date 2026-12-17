import { describe, expect, it } from 'vitest';
import { HeroAvatar, HeroIconButton } from '@/components/home/HeroControls';
import { html } from './render';

describe('HeroControls', () => {
  it('exposes accessible labels for profile and alert controls', () => {
    const out = html(
      <>
        <HeroAvatar name="Asha" label="Profile" onPress={() => {}} />
        <HeroIconButton icon="notifications" label="Notifications" dot onPress={() => {}} />
      </>,
    );
    expect(out).toContain('Profile');
    expect(out).toContain('Notifications');
  });
});
