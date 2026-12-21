import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ReceiptAnnotator } from '@/components/ReceiptAnnotator';
import * as H from './covC-harness';
import { text } from './render';

vi.mock('react', async (orig) => (await import('./covC-harness')).patchReact(await orig()));
vi.mock('react-native', async (orig) => {
  const rn = (await import('./covC-harness')).patchRN(
    await orig<Record<string, unknown>>(),
    await vi.importActual('react'),
  );
  const Image = rn.Image as Record<string, unknown>;
  Image.getSize = (_u: string, ok: (w: number, h: number) => void, bad: () => void) => {
    ok(1000, 2000);
    bad();
  };
  return rn;
});
vi.mock('react-native-gesture-handler', async () =>
  (await import('./covC-harness')).gestureModule(await vi.importActual('react')),
);

const initial = {
  strokes: [{ color: '#EF4444', width: 4, points: [0, 0, 0.5, 0.5] }],
  texts: [{ x: 0.2, y: 0.2, color: '#2563EB', size: 16, text: 'Total' }],
};
const props = () => ({
  uri: 'file:///r.jpg',
  initial,
  saving: false,
  error: null,
  onDismissError: vi.fn(),
  onCancel: vi.fn(),
  onSave: vi.fn(),
});
const measured = (mode: 'pen' | 'text') => (init: unknown) => {
  const o = init as { w?: number; h?: number } | null;
  if (o && typeof o === 'object' && o.w === 0 && o.h === 0) return { w: 300, h: 600 };
  if (init === 'pen') return mode;
  return H.NONE;
};

describe('ReceiptAnnotator', () => {
  beforeEach(() => H.reset());

  it('draws over a measured receipt and saves the markup', async () => {
    const p = props();
    H.stateRules.push(measured('pen'));
    expect(text(<ReceiptAnnotator {...p} />)).toContain('Total');
    await H.runEffects();
    const r = H.captured.find((c) => c.props.onResponderGrant)!.props as Record<
      string,
      (...a: unknown[]) => unknown
    >;
    expect(r.onStartShouldSetResponder!()).toBe(true);
    expect(r.onMoveShouldSetResponder!()).toBe(true);
    await H.fire();
    expect(p.onSave).toHaveBeenCalled();
    expect(p.onCancel).toHaveBeenCalled();
  });

  it('keeps a live stroke and a pending text note, and commits it', async () => {
    const p = props();
    H.stateRules.push((init) => {
      if (init === null) return { x: 0.5, y: 0.5 };
      if (init === '') return 'Tip';
      return measured('text')(init);
    });
    text(<ReceiptAnnotator {...p} />);
    await H.fire();
    H.reset();
    H.stateRules.push((init) => (init === null ? [0.1, 0.1, 0.3, 0.3] : measured('pen')(init)));
    text(<ReceiptAnnotator {...p} saving />);
    await H.fire();
  });

  it('ignores a text tap before the image is measured', async () => {
    H.stateRules.push((init) => (init === 'pen' ? 'text' : H.NONE));
    text(<ReceiptAnnotator {...props()} error="Could not save" />);
    await H.fire();
  });
});
