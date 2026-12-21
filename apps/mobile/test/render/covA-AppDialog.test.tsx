// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AppDialog } from '@/components/AppDialog';
import { DIALOG_CANCEL, DIALOG_CONFIRM, type DialogSlot } from '@/lib/dialogQueue';
import { cleanup, mount, press } from './covA-dom';

afterEach(cleanup);

const confirmSlot: DialogSlot = {
  id: 7,
  request: {
    title: 'Delete family?',
    body: 'This cannot be undone.',
    tone: 'danger',
    note: 'Last word',
    actions: [
      { id: DIALOG_CONFIRM, label: 'Delete family', tone: 'danger' },
      { id: DIALOG_CANCEL, label: 'Keep it', tone: 'quiet' },
    ],
  },
};

const sheetSlot: DialogSlot = {
  id: 9,
  busy: true,
  request: {
    title: 'Settle first',
    rows: [
      { key: 'a', label: 'Asha', hint: 'owes you', amount: { minor: 12345n, currency: 'INR' } },
      { key: 'b', label: 'Ravi' },
    ],
    moreRows: 'and 3 more',
    note: 'Info note',
    actions: [
      { id: 'cam', label: 'Take a photo', icon: 'camera', tile: true },
      { id: 'lib', label: 'Gallery', tile: true },
      { id: 'rm', label: 'Remove', tone: 'dangerQuiet', icon: 'trash' },
      { id: 'o', label: 'Outline', tone: 'outline' },
      { id: 'g', label: 'Ghost', tone: 'ghost', icon: 'add' },
      { id: DIALOG_CONFIRM, label: 'Go', tone: 'primary' },
    ],
  },
};

describe('AppDialog', () => {
  it('renders nothing with no slot', async () => {
    const m = await mount(<AppDialog slot={null} visible={false} onChoose={vi.fn()} />);
    expect(m.el.innerHTML).toBe('');
  });

  it('draws a danger popup and answers with the door taken', async () => {
    const onChoose = vi.fn();
    const m = await mount(<AppDialog slot={confirmSlot} visible onChoose={onChoose} />);
    expect(m.text()).toContain('Delete family?');
    expect(m.text()).toContain('This cannot be undone.');
    expect(m.text()).toContain('Last word');
    await press('Delete family');
    expect(onChoose).toHaveBeenCalledWith(7, DIALOG_CONFIRM);
  });

  it('answers the way out', async () => {
    const onChoose = vi.fn();
    await mount(<AppDialog slot={confirmSlot} visible onChoose={onChoose} />);
    // The scrim is labelled with the cancel door's words, so a reader hears the way out.
    await press('Keep it');
    expect(onChoose.mock.calls[0]?.[0]).toBe(7);
    expect([DIALOG_CANCEL, null]).toContain(onChoose.mock.calls[0]?.[1]);
  });

  it('draws rows, tiles and every door tone in a sheet', async () => {
    const onChoose = vi.fn();
    const m = await mount(<AppDialog slot={sheetSlot} visible onChoose={onChoose} />);
    const t = m.text();
    expect(t).toContain('Asha');
    expect(t).toContain('owes you');
    expect(t).toContain('and 3 more');
    expect(t).toContain('Take a photo');
    expect(t).toContain('Outline');
    await m.rerender(<AppDialog slot={null} visible={false} onChoose={onChoose} />);
  });

  it('draws an illustrated dialog centred with a brand door', async () => {
    const onChoose = vi.fn();
    const slot: DialogSlot = {
      id: 3,
      request: {
        title: 'Welcome',
        body: 'Hi',
        art: { uri: 'https://x/art.png' },
        actions: [{ id: DIALOG_CONFIRM, label: 'Start', icon: 'play' }],
      },
    };
    const m = await mount(<AppDialog slot={slot} visible onChoose={onChoose} />);
    expect(m.text()).toContain('Welcome');
    await press('Start');
    expect(onChoose).toHaveBeenCalledWith(3, DIALOG_CONFIRM);
  });
});
