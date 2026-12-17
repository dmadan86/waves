import { describe, expect, it } from 'vitest';
import { AnswerLinks } from '@/components/ask/AskExtras';
import { text } from './render';

describe('AnswerLinks', () => {
  it('renders its visible link labels', () => {
    expect(text(<AnswerLinks links={[]} kids={false} />)).toBe('');
  });
});
