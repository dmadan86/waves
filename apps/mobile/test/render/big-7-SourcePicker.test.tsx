import { describe, expect, it } from 'vitest';
import { SourcePicker } from '@/components/import/SourcePicker';
import { html } from './render';

describe('SourcePicker', () => {
  it('offers the supported import sources', () => {
    const out = html(
      <SourcePicker
        stage={null}
        error={null}
        errorValues={{ mb: 0, n: 0 }}
        onChoose={() => {}}
        onExamples={() => {}}
      />,
    );
    expect(out.toLowerCase()).toContain('file');
    expect(out.toLowerCase()).toContain('splitwise');
    expect(out.toLowerCase()).toContain('screenshot');
  });
});
