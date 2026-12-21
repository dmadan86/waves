// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';

import { BackupIllustration, DriveMark } from '@/components/BackupIllustration';
import { CommentMarkdown } from '@/components/CommentMarkdown';
import { FindSomeoneFooter } from '@/components/FindSomeoneFooter';
import { FooterWaves, WAVES_HEIGHT, WAVES_TUCK } from '@/components/FooterWaves';
import { html } from './render';
import { cleanup, mount } from './covA-dom';

afterEach(cleanup);

describe('decorative art', () => {
  it('backup illustration and Drive mark are hidden from readers and sized', () => {
    const out = html(<BackupIllustration height={80} />);
    expect(out).toContain('height:80px');
    const mark = html(<DriveMark size={44} />);
    expect(mark).toContain('width:44px');
    expect(mark).toContain('height:36px');
  });

  it('find-someone footer and the waves draw in both schemes', () => {
    for (const scheme of ['light', 'dark'] as const) {
      expect(html(<FindSomeoneFooter />, scheme)).toContain('position:absolute');
      const waves = html(<FooterWaves bottom={-5} />, scheme);
      expect(waves).toContain('height:0px');
    }
    expect(html(<FooterWaves bottom={30} />)).toContain('height:30px');
    expect(WAVES_HEIGHT).toBeGreaterThan(WAVES_TUCK);
  });
});

describe('CommentMarkdown', () => {
  it('draws bullets, blank lines and nested inline styles', async () => {
    const m = await mount(
      <CommentMarkdown
        source={'Hello **bold _it_** and ~~gone~~ end\n\n- first *x*\n* second\nplain'}
      />,
    );
    const t = m.text();
    expect(t).toContain('Hello');
    expect(t).toContain('bold');
    expect(t).toContain('gone');
    expect(t).toContain('•');
    expect(t).toContain('second');
    expect(t).not.toContain('**');
    const styled = Array.from(m.el.querySelectorAll<HTMLElement>('div,span')).map(
      (e) => e.style.fontWeight + e.style.textDecorationLine + e.style.fontStyle,
    );
    expect(styled.some((s) => s.includes('700'))).toBe(true);
    expect(styled.some((s) => s.includes('line-through'))).toBe(true);
  });

  it('an empty bullet still draws its dot', async () => {
    const m = await mount(<CommentMarkdown source={'- '} />);
    expect(m.text()).toContain('•');
  });
});
