import { describe, expect, it } from 'vitest';
import { isLinkTarget, linkButtons, parseAskLinks } from '../src/lib/ask/links';
import {
  creditLevel,
  nudgeFor,
  rerunSettled,
  shouldRerun,
  topupNext,
  usageFrom,
} from '../src/lib/ask/credits';

describe('Ask links', () => {
  it('accepts only closed routes and valid bounded ids', () => {
    expect(isLinkTarget('transactions')).toBe(true);
    expect(isLinkTarget('group:abc_1')).toBe(true);
    expect(isLinkTarget('group:bad/id')).toBe(false);
    expect(isLinkTarget('https://evil.test')).toBe(false);
    const links = parseAskLinks([
      { label: ' Go ', target: 'group:g1' },
      { label: 'dup', target: 'group:g1' },
      { label: 'kids', target: 'kids' },
      { label: 'bad', target: 'fake' },
    ]);
    expect(links).toEqual([
      { label: 'Go', target: 'group:g1' },
      { label: 'kids', target: 'kids' },
    ]);
    expect(linkButtons(links, { kids: false })).toEqual([
      { label: 'Go', pathname: '/group/[id]', params: { id: 'g1' } },
    ]);
  });
});

describe('Ask credits', () => {
  it('distinguishes unknown, zero, low and healthy balances', () => {
    expect(creditLevel(undefined, 2)).toBe('ok');
    expect(creditLevel(1, 2)).toBe('zero');
    expect(creditLevel(4, 2)).toBe('low');
    expect(creditLevel(5, 2)).toBe('ok');
    expect(nudgeFor('low', { low: false, zero: false })).toBe('low');
    expect(nudgeFor('low', { low: true, zero: false })).toBeNull();
  });
  it('keeps ad reruns idempotent and extracts plan usage only from complete charges', () => {
    expect(shouldRerun('credited')).toBe(true);
    expect(shouldRerun('declined')).toBe(false);
    expect(usageFrom({ source: 'plan', used: 2, limit: 10 } as never)).toEqual({
      used: 2,
      limit: 10,
    });
    expect(usageFrom({ source: 'credits', used: null, limit: null } as never)).toBeNull();
    expect(
      topupNext({ kind: 'topup', question: 'q', perAd: 1, eventId: 'e' }, [], new Set(['e'])),
    ).toBe('credits');
    expect(topupNext({ kind: 'topup', question: 'q', perAd: 1, done: true }, [])).toBe('none');
    expect(rerunSettled('ok')).toBe(true);
    expect(rerunSettled('declined')).toBe(false);
  });
});
