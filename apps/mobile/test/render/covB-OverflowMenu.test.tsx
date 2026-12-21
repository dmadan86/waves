// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { STRINGS_BY_LANGUAGE } from '@/i18n';
import { OverflowMenu, type OverflowMenuItem } from '@/components/OverflowMenu';
import { mount, tick } from './covB-dom';

const env = vi.hoisted(() => ({ push: vi.fn(), reduce: false }));
vi.mock('@/lib/navigation', () => ({ router: { push: env.push } }));
vi.mock('@/lib/reducedMotion', () => ({ useReducedMotion: () => env.reduce }));

const en = STRINGS_BY_LANGUAGE.en;

beforeEach(() => {
  env.push.mockClear();
  env.reduce = false;
});

describe('OverflowMenu (mounted)', () => {
  it('runs a row after the menu has closed, routes, toggles in place and skips disabled rows', async () => {
    const action = vi.fn();
    const toggled = vi.fn();
    const items: OverflowMenuItem[] = [
      { icon: 'settings', label: 'Settings', route: '/settings', section: 'a' },
      { icon: 'play', label: 'Replay tour', onPress: action, section: 'a', subtitle: 'Again' },
      {
        icon: 'moon',
        label: 'Dark',
        toggle: { value: false, onChange: toggled },
        section: 'b',
      },
      { icon: 'trash', label: 'Delete', tone: 'danger', disabled: true, hint: 'Not yours' },
    ];
    let visible = true;
    const onClose = vi.fn(() => {
      visible = false;
    });
    const tree = () => (
      <OverflowMenu
        visible={visible}
        onClose={onClose}
        items={items}
        header={{ name: 'Asha', avatar: null, route: '/me' }}
      />
    );
    const m = await mount(tree());
    expect(m.text()).toContain('Not yours');
    expect(m.text()).toContain('Again');

    await m.press('Dark');
    expect(toggled).toHaveBeenCalledWith(true);
    expect(onClose).not.toHaveBeenCalled();

    await m.press('Replay tour, Again');
    expect(onClose).toHaveBeenCalledTimes(1);
    await m.rerender(tree());
    await tick(500);
    expect(action).toHaveBeenCalled();
    expect(m.text()).not.toContain('Asha');

    visible = true;
    await m.rerender(tree());
    await m.press('Settings');
    await m.rerender(tree());
    await tick(500);
    expect(env.push).toHaveBeenCalledWith('/settings');

    visible = true;
    await m.rerender(tree());
    await m.press('Asha');
    await m.rerender(tree());
    await tick(500);
    expect(env.push).toHaveBeenCalledWith('/me');

    visible = true;
    await m.rerender(tree());
    await m.press(en.common.close);
    expect(onClose).toHaveBeenCalledTimes(4);
    await m.unmount();
  });

  it('opens from an anchor, with reduced motion, and starts closed when not visible', async () => {
    env.reduce = true;
    const m = await mount(
      <OverflowMenu
        visible
        onClose={() => undefined}
        items={[{ icon: 'add', label: 'One' }]}
        anchor={{ x: 300, y: 700, width: 24, height: 24 } as never}
      />,
    );
    expect(m.text()).toContain('One');
    await m.unmount();
    const closed = await mount(
      <OverflowMenu visible={false} onClose={() => undefined} items={[]} />,
    );
    expect(closed.text()).toBe('');
    await closed.unmount();
  });
});
