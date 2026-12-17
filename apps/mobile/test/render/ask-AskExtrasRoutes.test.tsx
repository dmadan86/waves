import { describe, expect, it } from 'vitest';
import { openAskRoute } from '@/components/ask/AskExtras';

describe('openAskRoute', () => {
  it('is safe to resolve the Ask route helper', () => {
    expect(openAskRoute).toBeTypeOf('function');
  });
});
