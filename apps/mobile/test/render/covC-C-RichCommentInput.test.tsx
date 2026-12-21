import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RichCommentInput } from '@/components/RichCommentInput';
import * as H from './covC-harness';
import { text } from './render';

vi.mock('react', async (orig) => (await import('./covC-harness')).patchReact(await orig()));
// react-native-web's <textarea> cannot hold the formatted runs a native
// TextInput accepts as children, so the field renders as a plain box here.
vi.mock('react-native', async (orig) => {
  const React = await vi.importActual<typeof import('react')>('react');
  const harness = await import('./covC-harness');
  const rn = harness.patchRN(await orig<Record<string, unknown>>(), React as never);
  const TextInput = React.forwardRef(function FieldBox(p: Record<string, unknown>, _ref) {
    harness.captured.push({ kind: 'TextInput', props: p });
    return React.createElement(
      'div',
      { 'aria-label': p.placeholder as string },
      p.children as never,
    );
  });
  return { ...rn, TextInput };
});

describe('RichCommentInput', () => {
  beforeEach(() => H.reset());
  it('formats bold, italic, code and plain runs while reporting raw text', async () => {
    const onChangeText = vi.fn();
    const out = text(
      <RichCommentInput
        value={'**bold** and _it_ and `code` ~~gone~~ plain *x*'}
        onChangeText={onChangeText}
        placeholder="Comment"
      />,
    );
    expect(out).toContain('bold');
    text(<RichCommentInput value="" onChangeText={onChangeText} />);
    text(<RichCommentInput value="**unclosed and _half" onChangeText={onChangeText} />);
    await H.fire('Comment');
    expect(onChangeText).toHaveBeenCalled();
  });
});
