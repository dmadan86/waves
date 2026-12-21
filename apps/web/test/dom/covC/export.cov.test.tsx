// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { api, installDom, mount } from '../harness';
import { seedGroup, SETTLEMENTS } from '../fixtures';

const saveBytes = vi.fn((..._args: unknown[]) => undefined);

beforeAll(async () => {
  await installDom();
  vi.doMock('@/lib/download', () => ({ saveBytes }));
});

async function open() {
  const Page = (await import('../../../src/app/g/[groupId]/export/page')).default;
  return mount(<Page />);
}

function seed() {
  seedGroup();
  api.handlers.settlements = () => [
    { ...SETTLEMENTS[0], status: 'confirmed', confirmed_at: '2026-01-06T00:00:00Z' },
  ];
}

/** Every frame's window, for the length of one test: the print dialog is the browser's. */
function frameWindow(win: { focus(): void; print(): void }) {
  const proto = window.HTMLIFrameElement.prototype;
  const original = Object.getOwnPropertyDescriptor(proto, 'contentWindow');
  Object.defineProperty(proto, 'contentWindow', { configurable: true, get: () => win });
  return () => {
    if (original) Object.defineProperty(proto, 'contentWindow', original);
  };
}

/** Fire the frame's load ourselves if the DOM has not. */
async function loadFrame() {
  await waitFor(() => expect(document.querySelector('iframe')).toBeTruthy());
  const f = document.querySelector('iframe') as HTMLIFrameElement | null;
  f?.onload?.(new Event('load'));
  return f;
}

describe('group export', () => {
  it('downloads CSV, JSON and Excel with the group name in the file', async () => {
    seed();
    await open();
    fireEvent.click(await screen.findByText('Download CSV'));
    await waitFor(() => expect(saveBytes).toHaveBeenCalledTimes(1));
    const [csv, type, name] = saveBytes.mock.calls[0]!;
    expect(type).toMatch(/text\/csv/);
    expect(name).toBe('waves-goa-trip.csv');
    expect(String(csv)).toContain('Dinner at Zeta');
    expect(String(csv)).toMatch(/^\uFEFFsection,date/);

    fireEvent.click(screen.getByText('Download JSON'));
    await waitFor(() => expect(saveBytes).toHaveBeenCalledTimes(2));
    expect(saveBytes.mock.calls[1]![2]).toBe('waves-goa-trip.json');
    expect(JSON.parse(String(saveBytes.mock.calls[1]![0])).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByText('Excel'));
    await waitFor(() => expect(saveBytes).toHaveBeenCalledTimes(3));
    expect(saveBytes.mock.calls[2]![2]).toBe('waves-goa-trip.xlsx');
  });

  it('disables every format when nothing is included', async () => {
    seed();
    await open();
    await screen.findByText('Download CSV');
    for (const box of screen.getAllByRole('checkbox')) fireEvent.click(box);
    expect((screen.getByText('Download CSV') as HTMLButtonElement).disabled).toBe(true);
  });

  it('prints a statement through a hidden frame', async () => {
    seed();
    const print = vi.fn();
    const restore = frameWindow({ focus() {}, print });
    try {
      await open();
      fireEvent.click(await screen.findByText('PDF'));
      const f = await loadFrame().catch(() => null);
      if (f) expect(f.srcdoc).toContain('Goa trip');
      await waitFor(() => expect(print).toHaveBeenCalled());
      expect(screen.queryByRole('alert')).toBeNull();
    } finally {
      restore();
    }
  });

  it('says so when the browser refuses to print', async () => {
    seed();
    const restore = frameWindow({
      focus() {},
      print() {
        throw new Error('blocked');
      },
    });
    try {
      await open();
      fireEvent.click(await screen.findByText('PDF'));
      await loadFrame().catch(() => null);
      expect(await screen.findByText(/Could not open the print dialog/)).toBeTruthy();
    } finally {
      restore();
    }
  });

  it('reports a failed read', async () => {
    seed();
    api.handlers.expenses = () => {
      throw new Error('down');
    };
    await open();
    fireEvent.click(await screen.findByText('Download CSV'));
    expect(await screen.findByRole('alert')).toBeTruthy();
  });
});
