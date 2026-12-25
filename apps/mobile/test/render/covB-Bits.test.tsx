// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { STRINGS_BY_LANGUAGE } from '@/i18n';
import { GroupSlimBar } from '@/components/GroupSlimBar';
import { InfoDisclosure } from '@/components/InfoDisclosure';
import { LostPicture } from '@/components/LostPicture';
import { mount } from './covB-dom';

const env = vi.hoisted(() => ({ back: vi.fn(), push: vi.fn(), hidden: false }));
vi.mock('@/lib/navigation', () => ({ router: { push: env.push }, useGoBack: () => env.back }));
vi.mock('@/lib/balanceHidden', () => ({
  useBalanceHidden: () => ({ hidden: env.hidden, ready: true }),
}));
vi.mock('@/components/GroupPhoto', () => ({ GroupPhoto: () => null }));

const en = STRINGS_BY_LANGUAGE.en;

beforeEach(() => {
  env.hidden = false;
  vi.clearAllMocks();
});

describe('small pieces', () => {
  it('GroupSlimBar goes back and searches, masked or not', async () => {
    const onSearch = vi.fn();
    const m = await mount(
      <GroupSlimBar
        groupId="g"
        group={{ id: 'g' } as never}
        name="Goa"
        currency="INR"
        myBalance={-500n}
        onSearch={onSearch}
      />,
    );
    expect(m.text()).toContain('Goa');
    await m.press(en.common.back);
    expect(env.back).toHaveBeenCalled();
    await m.press(en.group.searchExpenses);
    expect(onSearch).toHaveBeenCalled();
    await m.press(en.addExpense);
    expect(env.push).toHaveBeenCalled();
    await m.unmount();
    env.hidden = true;
    const h = await mount(
      <GroupSlimBar
        groupId="g"
        group={{ id: 'g' } as never}
        name="Goa"
        currency="INR"
        myBalance={0n}
        verdict="Ravi settles"
      />,
    );
    expect(h.text()).toContain('Ravi settles');
    await h.unmount();
  });

  it('InfoDisclosure folds its explanation, in both title looks', async () => {
    const m = await mount(<InfoDisclosure title="Budget" info="What it means" right={<b>R</b>} />);
    expect(m.text()).not.toContain('What it means');
    await m.press(en.common.about.replace('{title}', 'Budget'));
    expect(m.text()).toContain('What it means');
    const c = await mount(<InfoDisclosure title="Tag" info="i" titleVariant="caption" />);
    expect(c.text()).toContain('Tag');
    await c.unmount();
  });

  it('LostPicture draws', async () => {
    const m = await mount(<LostPicture />);
    expect(m.html()).toContain('div');
    await m.unmount();
  });
});
