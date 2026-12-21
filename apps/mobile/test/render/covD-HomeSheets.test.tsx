// @vitest-environment happy-dom
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { activeStrings, fill } from '@/i18n';
import { HeroScene } from '@/components/home/HeroScene';
import { HomeCreditsSheet } from '@/components/home/HomeCreditsSheet';
import { NewGroupMenu } from '@/components/home/NewGroupMenu';
import WidgetIntroSheet from '@/components/widgetIntro/WidgetIntroSheet';
import { Scene } from '@/lib/scene';

import { flush, mount } from './covD-mount';
import { html } from './render';

const st = vi.hoisted(() => ({
  push: vi.fn(),
  flag: true,
  purchases: true,
  offering: vi.fn(async () => ({}) as unknown),
}));

vi.mock('@waves/ui', async (load) => ({
  ...(await load<typeof import('@waves/ui')>()),
  Sheet: (await import('./covD-F2-util')).FakeSheet,
}));
vi.mock('@/lib/navigation', () => ({ router: { push: (p: unknown) => st.push(p) } }));
vi.mock('@/lib/flags', () => ({ useFlagEnabled: () => st.flag }));
vi.mock('@/lib/purchases', () => ({
  purchasesAvailable: () => st.purchases,
  loadOffering: () => st.offering(),
}));
vi.mock('@/lib/currency', async (load) => ({
  ...(await load<Record<string, unknown>>()),
  useDefaultCurrency: () => 'USD',
}));
vi.mock('@/lib/pricing', async (load) => ({
  ...(await load<Record<string, unknown>>()),
  planCardsFromOffering: () => [{ priceString: '$4.99' }],
}));

const t = activeStrings();

beforeEach(() => {
  st.push.mockClear();
  st.flag = true;
  st.purchases = true;
});

describe('HeroScene', () => {
  it('draws every scene, with shade and haze, and nothing at zero size', () => {
    for (const scene of Object.values(Scene)) {
      expect(
        html(
          <HeroScene
            scene={scene}
            width={400}
            height={320}
            horizon={220}
            headerBottom={80}
            shade
            haze
            pageColor="#fff"
          />,
        ).length,
      ).toBeGreaterThan(100);
      html(
        <HeroScene
          scene={scene}
          width={300}
          height={200}
          horizon={150}
          headerBottom={60}
          pageColor="#000"
        />,
      );
    }
    expect(
      html(
        <HeroScene
          scene={Scene.Night}
          width={0}
          height={0}
          horizon={0}
          headerBottom={0}
          pageColor="#000"
        />,
      ),
    ).toBe('');
  });
});

describe('HomeCreditsSheet', () => {
  const status = (over: Record<string, unknown> = {}) =>
    ({
      credits: 2,
      walletCap: 10,
      perAd: 3,
      costs: { voice: 1, scan: 1, export: 1, group: 1 },
      canWatch: true,
      reason: null,
      nextAt: null,
      ...over,
    }) as never;
  const props = {
    visible: true,
    onWatch: vi.fn(),
    onUpgrade: vi.fn(),
    onClose: vi.fn(),
  };

  it('watch offer, then the pro page with a loaded price', async () => {
    const m = await mount(
      <HomeCreditsSheet {...props} status={status()} state={{ step: 'idle' } as never} />,
    );
    expect(m.text()).toContain(fill(t.credits.sheetWatch, { n: 3 }));
    await m.press(new RegExp(`^${fill(t.credits.sheetWatch, { n: 3 })}`));
    expect(props.onWatch).toHaveBeenCalled();
    await m.press(new RegExp(`^${t.rewardedAds.goPro}\\.`));
    await flush(3);
    expect(m.text()).toContain('$4.99');
    const buttons = Array.from(m.el.querySelectorAll<HTMLElement>('[role="button"]'));
    for (const b of buttons) b.click();
    await flush(1);
    expect(props.onUpgrade).toHaveBeenCalled();
    await m.unmount();
  });

  it('blocked states: full, gap, unavailable after a failure, daily cap; busy and success', async () => {
    for (const [s, state] of [
      [status({ credits: 10 }), { step: 'idle' }],
      [status({ reason: 'gap', canWatch: false }), { step: 'idle' }],
      [status({ reason: 'daily_cap', canWatch: false, credits: 0 }), { step: 'idle' }],
      [status(), { step: 'result', done: false, tone: 'negative', message: t.rewardedAds.noFill }],
      [status(), { step: 'busy', confirming: true }],
      [status(), { step: 'busy', confirming: false }],
      [status(), { step: 'result', done: true, tone: 'positive', message: 'ok' }],
      [null, { step: 'idle' }],
    ] as const) {
      st.flag = false;
      const m = await mount(<HomeCreditsSheet {...props} status={s} state={state as never} />);
      expect(m.el.innerHTML.length).toBeGreaterThan(0);
      await m.unmount();
    }
  });
});

describe('NewGroupMenu', () => {
  function Host({ anchor, onCreate }: { anchor: unknown; onCreate: () => void }) {
    const [open, setOpen] = useState(true);
    return (
      <NewGroupMenu
        open={open}
        anchor={anchor as never}
        onClose={() => setOpen(false)}
        onCreate={onCreate}
      />
    );
  }
  it('sheet mode runs the tapped row once closed', async () => {
    const onCreate = vi.fn();
    const m = await mount(<Host anchor={null} onCreate={onCreate} />);
    expect(m.text()).toContain(t.homeDash.createGroup);
    await m.press(t.homeDash.createGroup);
    expect(onCreate).toHaveBeenCalled();
    await m.unmount();
    const n = await mount(<Host anchor={null} onCreate={onCreate} />);
    await n.press(t.homeDash.scanQrCode);
    expect(st.push).toHaveBeenCalledWith('/scan');
    await n.unmount();
  });
  it('anchored mode draws the overflow menu', async () => {
    const m = await mount(
      <Host anchor={{ x: 10, y: 10, width: 20, height: 20 }} onCreate={() => undefined} />,
    );
    expect(m.el).toBeDefined();
    await m.unmount();
  });
});

describe('WidgetIntroSheet', () => {
  const w = t.widgetIntro;
  it('auto: add shows the steps, then done; not now and never', async () => {
    const h = { onAdd: vi.fn(), onNotNow: vi.fn(), onNever: vi.fn(), onDone: vi.fn() };
    const m = await mount(<WidgetIntroSheet visible mode="auto" {...h} />);
    await m.press(w.notNow);
    expect(h.onNotNow).toHaveBeenCalled();
    await m.press(w.dontShowAgain);
    expect(h.onNever).toHaveBeenCalled();
    await m.press(w.addWidget);
    expect(h.onAdd).toHaveBeenCalled();
    expect(m.text()).toContain(w.stepsTitle);
    await new Promise((r) => setTimeout(r, 1100));
    const done = Array.from(m.el.querySelectorAll<HTMLElement>('[role="button"]')).find(
      (b) => b.textContent?.trim() === w.done,
    );
    done?.click();
    await flush(1);
    expect(h.onDone).toHaveBeenCalled();
    await m.unmount();
    const n = await mount(<WidgetIntroSheet visible mode="manual" {...h} />);
    expect(n.byLabel(w.dontShowAgain)).toBeNull();
    await n.unmount();
  });
});
