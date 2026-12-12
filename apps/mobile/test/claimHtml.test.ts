import { describe, expect, it } from 'vitest';

import { buildClaim, type ClaimLine } from '../src/lib/claim/claim';
import { claimToHtml, type ClaimLabels } from '../src/lib/claim/claimHtml';

const labels: ClaimLabels = {
  title: 'Expense claim',
  claimant: 'Claimant',
  employer: 'Employer',
  period: 'Period',
  reference: 'Reference',
  generatedOn: 'Generated',
  date: 'Date',
  description: 'Description',
  category: 'Category',
  place: 'Place',
  amount: 'Amount',
  bill: 'Bill',
  yes: 'Yes',
  no: 'No',
  total: 'Total',
  time: 'Time',
  noBill: 'No bill',
  noPlace: 'No place',
  billPages: 'Bill pages',
  employeeSignature: 'Employee',
  approvedBy: 'Approved by',
  date2: 'Date',
  generatedWith: 'Generated with Waves',
  photoCount: (n) => `${n} photo(s)`,
};

function line(id: string, overrides: Partial<ClaimLine> = {}): ClaimLine {
  return {
    id,
    date: '2026-12-01',
    capturedAt: '2026-12-01T10:00:00Z',
    description: 'Taxi',
    category: 'Travel',
    place: 'Station',
    amount: 1234n,
    currency: 'USD',
    photos: ['file:///receipt.jpg'],
    ...overrides,
  };
}

function render(
  lines: readonly ClaimLine[],
  employer: string | null = 'Acme',
  includePhotos = true,
  dir: 'ltr' | 'rtl' = 'ltr',
) {
  const claim = buildClaim({
    claimant: '<script>alert(1)</script>',
    employer,
    generatedOn: '2026-12-12',
    lines,
  });
  return claimToHtml(claim, labels, { locale: 'en-US', dir, includePhotos });
}

describe('claimToHtml', () => {
  it('escapes user text and photo source attributes', () => {
    const html = render([
      line('a', {
        description: '<script>bad</script>',
        place: '" onclick="bad',
        photos: ['file:///x" onerror="bad'],
      }),
    ]);
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('&lt;script&gt;bad&lt;/script&gt;');
    expect(html).toContain('&quot; onclick=&quot;bad');
    expect(html).toContain('file:///x&quot; onerror=&quot;bad');
    expect(html).not.toContain('<script>');
  });

  it('omits photos when disabled and creates bill pages only for lines with photos', () => {
    const rows = [line('a', { photos: [] }), line('b', { description: 'Has receipt' })];
    expect(render(rows, 'Acme', false)).not.toContain('<img');
    const html = render(rows);
    expect(html.match(/class="bill-page"/g)).toHaveLength(1);
    expect(html).toContain('Has receipt');
    expect(html).toContain('No');
  });

  it('omits null employer, includes totals and footer labels, and sets rtl direction', () => {
    const html = render(
      [line('usd'), line('eur', { currency: 'EUR', amount: 500n })],
      null,
      false,
      'rtl',
    );
    expect(html).toContain('dir="rtl"');
    expect(html).not.toContain('<span class="label">Employer</span>');
    expect(html).toContain('Employee');
    expect(html).toContain('Approved by');
    expect(html).toContain('Generated with Waves');
    expect(html).toContain('USD (1)');
    expect(html).toContain('EUR (1)');
  });

  it('renders every template with and without a logo, same data', () => {
    const claim = buildClaim({
      claimant: 'Sam',
      name: 'Chennai trip',
      generatedOn: '2026-12-12',
      lines: [line('a'), line('b', { date: '2027-01-03', description: 'Hotel' })],
    });
    for (const template of ['classic', 'compact', 'modern'] as const) {
      const plain = claimToHtml(claim, labels, {
        locale: 'en-US',
        dir: 'ltr',
        includePhotos: true,
        template,
        logo: null,
      });
      const branded = claimToHtml(claim, labels, {
        locale: 'en-US',
        dir: 'ltr',
        includePhotos: true,
        template,
        logo: 'data:image/png;base64,AAA',
      });
      expect(plain).not.toContain('class="logo"');
      expect(branded).toContain('class="logo"');
      for (const html of [plain, branded]) {
        expect(html).toContain('Expense claim · Chennai trip');
        expect(html).toContain('Hotel');
        expect(html).toContain('Generated with Waves');
      }
    }
  });

  it('compact puts thumbnails on the summary page; classic and modern add bill pages', () => {
    const claim = buildClaim({ claimant: 'Sam', generatedOn: '2026-12-12', lines: [line('a')] });
    const make = (template: 'classic' | 'compact' | 'modern') =>
      claimToHtml(claim, labels, { locale: 'en-US', dir: 'ltr', includePhotos: true, template });
    expect(make('compact')).toContain('class="thumbs"');
    expect(make('compact')).not.toContain('class="bill-page"');
    expect(make('classic')).toContain('class="bill-page"');
    expect(make('modern')).toContain('class="bill-page"');
  });
});
