import { describe, expect, it } from 'vitest';
import { listFooter } from '../src/lib/voiceAgentListPure';

describe('voice action list footer', () => {
  it('disables empty lists and holds add while a pending row has a problem', () => {
    expect(listFooter([])).toMatchObject({ kind: 'none', disabled: true });
    expect(listFooter([{ problem: true, status: 'pending' }])).toMatchObject({
      kind: 'add',
      disabled: true,
      count: 0,
    });
  });
  it('counts retryable rows, blocks while running, and offers add another after success', () => {
    expect(
      listFooter([
        { problem: false, status: 'failed' },
        { problem: false, status: 'pending' },
      ]),
    ).toMatchObject({ kind: 'add', count: 2, disabled: false });
    expect(listFooter([{ problem: false, status: 'running' }]).disabled).toBe(true);
    expect(
      listFooter([
        { problem: false, status: 'done' },
        { problem: false, status: 'discarded' },
      ]),
    ).toMatchObject({ kind: 'done', addAnother: true });
  });
});
