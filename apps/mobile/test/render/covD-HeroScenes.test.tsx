// @vitest-environment happy-dom
import { act } from 'react';
import { Text, View } from 'react-native';
import { describe, expect, it, vi } from 'vitest';

import { FriendsHeroBackground } from '@/components/home/FriendsHeroBackground';
import { ScenicScreen } from '@/components/hero/ScenicScreen';
import { Scene } from '@/lib/scene';

import { mount } from './covD-mount';

const st = vi.hoisted(() => ({ bar: [] as string[], reduce: false }));
vi.mock('@/components/ScenicScreenHero', () => ({
  useHeroStatusBar: (s: string) => st.bar.push(s),
}));
vi.mock('@/lib/reducedMotion', () => ({ useReducedMotion: () => st.reduce }));

const hero = (scene: Scene, width = 400, height = 300) => (
  <FriendsHeroBackground
    scene={scene}
    width={width}
    height={height}
    horizon={200}
    headerBottom={80}
    pageColor="#ffffff"
  />
);

describe('FriendsHeroBackground', () => {
  it('draws the moment photo and crossfades to a new one', async () => {
    const m = await mount(hero(Scene.Morning));
    expect(
      m.el.querySelectorAll('img').length + m.el.querySelectorAll('div').length,
    ).toBeGreaterThan(0);
    const before = m.el.innerHTML;
    await m.rerender(hero(Scene.Night));
    expect(m.el.innerHTML).not.toBe(before);
    await m.rerender(hero(Scene.Evening));
    await m.unmount();
  });

  it('jumps straight there under reduced motion, and draws nothing at zero size', async () => {
    st.reduce = true;
    const m = await mount(hero(Scene.Sunset));
    await m.rerender(hero(Scene.Afternoon));
    await m.rerender(hero(Scene.Winter, 0, 0));
    expect(m.el.innerHTML).toBe('');
    await m.unmount();
    st.reduce = false;
  });
});

describe('ScenicScreen', () => {
  it('scroll body: background, both header copies, card and children', async () => {
    const bg = vi.fn(() => <Text>scene</Text>);
    const m = await mount(
      <ScenicScreen
        background={bg}
        header={(ink, solid) => <Text>{`hdr-${solid ? 'solid' : 'hero'}-${ink}`}</Text>}
        card={() => <Text>the card</Text>}
      >
        <Text>body</Text>
      </ScenicScreen>,
    );
    const t = m.text();
    expect(t).toContain('scene');
    expect(t).toContain('hdr-hero-#FFFFFF');
    expect(t).toContain('hdr-solid');
    expect(t).toContain('the card');
    expect(t).toContain('body');
    expect(bg).toHaveBeenCalledWith(expect.objectContaining({ pageColor: expect.any(String) }));
    expect(st.bar.at(-1)).toBe('light');
    await m.unmount();
  });

  it('list mode hands the list its scroll handler and top; compact skips the card', async () => {
    let handler: unknown = null;
    const m = await mount(
      <ScenicScreen
        background={() => null}
        header={() => <Text>h</Text>}
        card={() => <Text>card</Text>}
        list={({ onScroll, top, keyboardShouldPersistTaps }) => {
          handler = onScroll;
          return (
            <View>
              {top}
              <Text>{`list-${keyboardShouldPersistTaps}`}</Text>
            </View>
          );
        }}
      />,
    );
    expect(m.text()).toContain('card');
    expect(m.text()).toContain('list-handled');
    expect(handler).toBeTruthy();
    await m.unmount();

    const c = await mount(
      <ScenicScreen
        compact
        keyboardShouldPersistTaps="always"
        background={() => null}
        header={() => <Text>h</Text>}
        card={() => <Text>card</Text>}
        list={({ top }) => (
          <View>
            {top}
            <Text>list</Text>
          </View>
        )}
      />,
    );
    expect(c.text()).not.toContain('card');
    await c.unmount();
  });

  it('the header turns opaque once scrolled', async () => {
    let scroll: ((e: unknown) => void) | null = null;
    const m = await mount(
      <ScenicScreen
        background={() => null}
        header={() => <Text>h</Text>}
        card={() => <Text>card</Text>}
        list={({ onScroll, top }) => {
          scroll = onScroll as never;
          return <View>{top}</View>;
        }}
      />,
    );
    // The hero hands its scroll handler to the list it wraps; before a scroll the
    // status bar stays light over the photo.
    expect(typeof scroll).toBe('function');
    expect(st.bar.at(-1)).toBe('light');
    await act(async () => {
      scroll!({ nativeEvent: { contentOffset: { y: 40 } } });
    });
    expect(st.bar.at(-1)).toBe('dark');
    await m.unmount();
  });
});
