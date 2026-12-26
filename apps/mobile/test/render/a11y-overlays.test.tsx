// @vitest-environment happy-dom
/**
 * What a screen reader can reach and hear in the shared pieces.
 *
 * On iOS an accessible view hides everything inside it, and a Pressable is accessible unless told
 * otherwise. react-native-web drops that flag, so Pressable and Modal are replaced here with
 * elements that keep it, and each test asks whether the content sits inside an accessible box.
 */
import { createElement, type ReactNode } from 'react';
import { AccessibilityInfo } from 'react-native';
import { Callout, Popup, Sheet, Text, Toast } from '@waves/ui';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { OtpInput } from '@/components/OtpInput';
import { SettleConfirmSheet } from '@/components/settle/SettleConfirmSheet';
import { SortMenu } from '@/components/SortMenu';
import { cleanup, flush, mount } from './covA-dom';

vi.mock('react-native', async (original) => {
  const rn = await original<Record<string, unknown>>();
  type P = Record<string, unknown> & { children?: unknown };
  const kids = (p: P) =>
    (typeof p.children === 'function'
      ? (p.children as (s: object) => ReactNode)({ pressed: false })
      : p.children) as ReactNode;
  return {
    ...rn,
    Modal: (p: P) => (p.visible === false ? null : createElement('div', null, kids(p))),
    Pressable: (p: P) =>
      createElement(
        'div',
        {
          'data-accessible': String(p.accessible !== false),
          role: p.accessibilityRole as string,
          'aria-label': p.accessibilityLabel as string,
          'aria-valuetext': (p.accessibilityValue as { text?: string } | undefined)?.text,
          onClick: p.onPress as () => void,
        },
        kids(p),
      ),
  };
});

const node = (text: string): HTMLElement =>
  [...document.querySelectorAll<HTMLElement>('*')].filter((e) => e.textContent === text).at(-1)!;
const hiddenBy = (el: HTMLElement) => el.parentElement!.closest('[data-accessible="true"]');

let said: string[];
beforeEach(() => {
  said = [];
  vi.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation((m) => {
    said.push(m);
  });
});
afterEach(async () => {
  await cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('overlays keep their content reachable', () => {
  it('a Sheet: rows and the title action are not inside an accessible box', async () => {
    await mount(
      <Sheet visible onClose={() => {}} title="Pick one" titleAction={<Text>All</Text>}>
        <Text>Row</Text>
      </Sheet>,
    );
    expect(hiddenBy(node('Row'))).toBeNull();
    expect(hiddenBy(node('All'))).toBeNull();
  });

  it('a Sheet: the title is a heading and the handle is a named Close button', async () => {
    await mount(
      <Sheet visible onClose={() => {}} title="Pick one" closeLabel="Shut">
        <Text>Row</Text>
      </Sheet>,
    );
    const title = node('Pick one');
    expect(title.closest('h1,h2,[role="heading"]')).not.toBeNull();
    expect(title.closest('[aria-label="Shut"]')).toBeNull();
    // The scrim, and the handle inside the card.
    expect(document.querySelectorAll('[role="button"][aria-label="Shut"]')).toHaveLength(2);
  });

  it('a Popup: its content is not inside an accessible box', async () => {
    await mount(
      <Popup visible onClose={() => {}}>
        <Text>Sure?</Text>
      </Popup>,
    );
    expect(hiddenBy(node('Sure?'))).toBeNull();
  });

  it('the sort menu: options sit beside the scrim, and the scrim still closes', async () => {
    const onClose = vi.fn();
    await mount(
      <SortMenu
        open
        onClose={onClose}
        anchor={null}
        title="Sort"
        closeLabel="Close"
        options={[{ key: 'new', label: 'Newest', icon: 'time' }]}
        activeKey="new"
        activeIndicator="checkmark"
        onPick={() => {}}
      />,
    );
    const option = document.querySelector<HTMLElement>('[aria-label="Newest"]')!;
    expect(hiddenBy(option)).toBeNull();
    document.querySelector<HTMLElement>('[aria-label="Close"]')!.click();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('settle up: a typed amount has its own name, outside any grouped row', async () => {
    const sheet = (editable: boolean) => (
      <SettleConfirmSheet
        visible
        onClose={() => {}}
        onConfirm={() => {}}
        title="Record"
        body="Body"
        avatar={null}
        name="Asha"
        relation="You owe"
        amount={5000n}
        currency="INR"
        confirmLabel="Save"
        defaultMethod="cash"
        editable={editable}
      />
    );
    const m = await mount(sheet(true));
    expect(document.querySelector('input')!.getAttribute('aria-label')).toMatch(/^Amount/);
    expect(document.querySelector('[aria-label^="Asha. You owe"]')).toBeNull();
    await m.rerender(sheet(false));
    expect(document.querySelector('[aria-label^="Asha. You owe"]')).not.toBeNull();
  });
});

describe('one-time code', () => {
  it('names the field and reads the digits typed, not the placeholder zeros', async () => {
    const m = await mount(
      <OtpInput value="12" onChangeText={() => {}} accessibilityLabel="Code" />,
    );
    const box = () => document.querySelector('[data-accessible="true"][aria-label="Code"]')!;
    expect(box().getAttribute('aria-valuetext')).toBe('1 2');
    await m.rerender(<OtpInput value="" onChangeText={() => {}} accessibilityLabel="Code" />);
    expect(box().getAttribute('aria-valuetext')).toBeNull();
  });
});

describe('errors are spoken', () => {
  it('a Text with the alert role announces on arrival and on change, once each', async () => {
    const line = (text: string) => <Text accessibilityRole="alert">{text}</Text>;
    const m = await mount(line('No'));
    await m.rerender(line('No'));
    await m.rerender(line('Still no'));
    expect(said).toEqual(['No', 'Still no']);
  });

  it('plain text stays quiet', async () => {
    await mount(<Text>Hello</Text>);
    expect(said).toEqual([]);
  });

  it('a negative Callout announces title and body; other tones do not', async () => {
    await mount(
      <>
        <Callout title="Not saved">Try again</Callout>
        <Callout tone="info">Tip</Callout>
      </>,
    );
    expect(said).toEqual(['Not saved. Try again']);
  });

  it('a negative Toast is announced once, not by its Callout as well', async () => {
    await mount(<Toast visible message="Failed" tone="negative" onDone={() => {}} bottom={0} />);
    expect(said).toEqual(['Failed']);
  });
});

describe('a toast with an action', () => {
  const undo = { label: 'Undo', onPress: () => {} };
  it.each([
    [true, 0],
    [false, 1],
  ])('screen reader %s: after its normal time it is done %i times', async (on, calls) => {
    vi.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(on);
    const onDone = vi.fn();
    await mount(
      <Toast visible message="Deleted" onDone={onDone} bottom={0} durationMs={30} action={undo} />,
    );
    await flush(80);
    expect(onDone).toHaveBeenCalledTimes(calls);
  });
});
