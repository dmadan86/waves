import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  adSheetTaken,
  claimAdSheet,
  releaseAdSheet,
  resetAdSheetLock,
} from '../src/lib/adSheetLock';
const overlay = vi.hoisted(() => ({ setOverlayBusy: vi.fn() }));
vi.mock('../src/lib/firstRun', () => overlay);

describe('rewarded ad sheet lock', () => {
  beforeEach(() => {
    resetAdSheetLock();
    vi.clearAllMocks();
  });
  it('allows one owner and blocks a competing sheet until release', () => {
    const a = Symbol('a');
    const b = Symbol('b');
    expect(claimAdSheet(a)).toBe(true);
    expect(adSheetTaken(b)).toBe(true);
    expect(claimAdSheet(b)).toBe(false);
    releaseAdSheet(b);
    expect(adSheetTaken(b)).toBe(true);
    releaseAdSheet(a);
    expect(claimAdSheet(b)).toBe(true);
  });
  it('clears ownership on reset', () => {
    const a = Symbol('a');
    claimAdSheet(a);
    resetAdSheetLock();
    expect(adSheetTaken(Symbol('b'))).toBe(false);
  });
});
