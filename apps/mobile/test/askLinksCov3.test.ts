import { describe, expect, it } from 'vitest';
import { isLinkTarget, linkRoute, parseAskLinks, planningPath } from '../src/lib/ask/links';

describe('Ask link parsing and routing', () => {
  it('parses supported links and ignores malformed or unsupported targets', () => {
    expect(isLinkTarget('group:abc')).toBe(true);
    expect(isLinkTarget('javascript:alert(1)')).toBe(false);
    expect(
      parseAskLinks([
        { label: 'Open', target: 'group:abc' },
        { label: 'Bad', target: 'javascript:1' },
        null,
      ]),
    ).toEqual([{ label: 'Open', target: 'group:abc' }]);
  });
  it('maps known targets and planning shortcuts to app routes', () => {
    expect(planningPath('budgets')).toContain('budgets');
    expect(linkRoute('group:abc', { kids: true })).toEqual({
      pathname: '/group/[id]',
      params: { id: 'abc' },
    });
    expect(linkRoute('bad:target', { kids: true })).toBeNull();
  });
});
