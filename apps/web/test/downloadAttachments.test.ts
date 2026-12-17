import { afterEach, describe, expect, it, vi } from 'vitest';

import { saveBytes, saveFile, toBlob } from '../src/lib/download';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('toBlob', () => {
  it('keeps text as text', async () => {
    const blob = toBlob({ content: 'a,b\n', contentType: 'text/csv', filename: 'x.csv' } as never);
    expect(blob.type).toBe('text/csv');
    expect(await blob.text()).toBe('a,b\n');
  });

  it('decodes base64 byte for byte, high bytes included', async () => {
    const b64 = btoa(String.fromCharCode(0x25, 0x50, 0xff, 0x80));
    const blob = toBlob({
      content: b64,
      encoding: 'base64',
      contentType: 'application/pdf',
      filename: 'x.pdf',
    } as never);
    expect(blob.size).toBe(4);
    expect([...new Uint8Array(await blob.arrayBuffer())]).toEqual([0x25, 0x50, 0xff, 0x80]);
  });
});

describe('saving', () => {
  function browser() {
    const timers: (() => void)[] = [];
    const anchor = { click: vi.fn(), href: '', download: '' };
    const revoke = vi.fn();
    vi.stubGlobal('document', { createElement: () => anchor });
    vi.stubGlobal('window', { setTimeout: (f: () => void) => timers.push(f) });
    vi.stubGlobal('URL', { createObjectURL: () => 'blob:1', revokeObjectURL: revoke });
    return { anchor, revoke, timers };
  }

  it('clicks an anchor named by the server, then revokes the url', () => {
    const { anchor, revoke, timers } = browser();
    saveFile({ content: 'x', contentType: 'text/plain', filename: 'out.txt' } as never);
    expect(anchor.download).toBe('out.txt');
    expect(anchor.href).toBe('blob:1');
    expect(anchor.click).toHaveBeenCalledOnce();
    // Revoking before the click can hand over an empty file, so it waits for the next tick.
    expect(revoke).not.toHaveBeenCalled();
    timers.forEach((f) => f());
    expect(revoke).toHaveBeenCalledWith('blob:1');
  });

  it('saves raw bytes the same way', () => {
    const { anchor, revoke, timers } = browser();
    saveBytes(new Uint8Array([1, 2]), 'application/zip', 'a.zip');
    expect(anchor.download).toBe('a.zip');
    expect(revoke).not.toHaveBeenCalled();
    timers.forEach((f) => f());
    expect(revoke).toHaveBeenCalledOnce();
  });
});

describe('attachment sizing', async () => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://localhost');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
  const { fitWithin, isAttachable, MAX_EDGE, MAX_SOURCE_BYTES } =
    await import('../src/lib/expenseAttachments');

  it('never enlarges, and keeps the aspect ratio when shrinking', () => {
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(4000, 3000)).toEqual({ width: MAX_EDGE, height: 1500 });
    expect(fitWithin(3000, 6000, 1000)).toEqual({ width: 500, height: 1000 });
  });

  it('takes only non-empty images within the ceiling', () => {
    expect(isAttachable({ type: 'image/png', size: 10 })).toBe(true);
    expect(isAttachable({ type: 'application/pdf', size: 10 })).toBe(false);
    expect(isAttachable({ type: 'image/png', size: 0 })).toBe(false);
    expect(isAttachable({ type: 'image/png', size: MAX_SOURCE_BYTES + 1 })).toBe(false);
  });
});
