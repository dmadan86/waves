import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (p: string): string =>
  readFileSync(join(__dirname, '../src/components/standard', p), 'utf8');

describe('collapsing titles keep their heading in the header row', () => {
  it('keeps the back button and title as siblings in a row with a shrinkable one-line title', () => {
    const header = read('HeaderBar.tsx');
    const rowStart = header.indexOf('<Row\n        style={{');
    const rowEnd = header.indexOf('</Row>', rowStart);
    const row = header.slice(rowStart, rowEnd);
    const back = row.indexOf('<Pressable');
    const title = row.indexOf('<Text');

    expect(row).toContain("flexDirection: 'row'");
    expect(row.indexOf('</Pressable>', back)).toBeLessThan(title);
    expect(row).toMatch(
      /<View style=\{\{ flex: 1, minWidth: 0 \}\}>[\s\S]*?<Text[\s\S]*?flexShrink: 1[\s\S]*?numberOfLines=\{1\}/,
    );
    expect(row).toMatch(
      /variant="heading"[\s\S]*?accessibilityRole="header"[\s\S]*?numberOfLines=\{1\}[\s\S]*?fontWeight: '800'[\s\S]*?fontSize: 21[\s\S]*?lineHeight: 26/,
    );
  });

  it('measures the body range without rendering the title text again', () => {
    const largeTitle = read('CollapsingTitle.tsx');
    const body = largeTitle.slice(
      largeTitle.indexOf('export function LargeTitle'),
      largeTitle.indexOf("/**\n * The bar's fold measurement"),
    );
    expect(body).toContain('onLayout=');
    expect(body).toContain('height: 1');
    expect(body).not.toMatch(/<Text[^>]*>[\s\S]*?\{title\}/);
    expect(body).not.toContain('variant="heading"');
  });
});
