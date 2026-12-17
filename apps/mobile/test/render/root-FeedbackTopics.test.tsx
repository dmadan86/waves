import { describe, expect, it, vi } from 'vitest';

import { FeedbackTopicGrid } from '@/components/FeedbackTopics';
import { text } from './render';

describe('FeedbackTopicGrid', () => {
  it('renders the topic options and selected topic', () => {
    const out = text(<FeedbackTopicGrid selected={['receipts']} onToggle={vi.fn()} />);
    expect(out).toMatch(/receipt/i);
    expect(out).toMatch(/voice/i);
    expect(out).toMatch(/how it looks/i);
  });
});
