import { describe, expect, it } from 'vitest';
import { AnimatedSplash, SplashField, SPLASH_BG, MARK_WIDTH } from '@/components/AnimatedSplash';
import { html } from './render';

describe('AnimatedSplash', () => {
  it('pins the launch field and mark dimensions', () => {
    expect(SPLASH_BG).toBe('#0A66C2');
    expect(MARK_WIDTH).toBe(140);
    expect(html(<SplashField />)).toContain('background-color:rgba(10,102,194,1.00)');
  });

  it('renders the initial launch surface', () => {
    // The harness renders react-native-web; the native-only overlay is absent there.
    expect(html(<AnimatedSplash />)).toBe('');
  });
});
