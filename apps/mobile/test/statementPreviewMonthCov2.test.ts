import { describe, it, expect } from 'vitest';
import { previewsLeft } from '@/lib/statementImport/previews';
describe('preview allowance bounds', () => {
  it('never returns negative allowance and rolls malformedly high usage to zero', () => {
    expect(previewsLeft({ month: 'm', used: 9 }, 'm')).toBe(0);
    expect(previewsLeft({ month: 'm', used: -1 }, 'm')).toBe(3);
  });
});
