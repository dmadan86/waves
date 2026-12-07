import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { test, expect } from '@playwright/test';

import { renderExportHtml, type ExportRow } from '../src/lib/groupExport';

/**
 * The printed statement must carry Tamil, Hindi and Arabic as real text. Print
 * the same HTML the export page prints, to a PDF, and read the text back out.
 */
const SAMPLES: Record<string, { lang: string; rtl: boolean; text: string }> = {
  ta: { lang: 'ta', rtl: false, text: 'இரவு உணவு' },
  hi: { lang: 'hi', rtl: false, text: 'रात का खाना' },
  ar: { lang: 'ar', rtl: true, text: 'عشاء' },
};

for (const [name, sample] of Object.entries(SAMPLES)) {
  test(`statement PDF keeps ${name} text extractable`, async ({ page }) => {
    const row: ExportRow = {
      kind: 'expense',
      section: 'Expense',
      date: '2026-12-07',
      description: sample.text,
      currency: 'INR',
      amount: '1,250.50',
      from: '',
      to: '',
    };
    const html = renderExportHtml(
      [row],
      {
        title: 'Waves',
        generated: 'g',
        kinds: { expense: 'E', balance: 'B', settlement: 'S', total: 'T' },
        colDate: 'd',
        colDescription: 'x',
        colAmount: 'a',
        colFromTo: 'f',
      },
      sample.lang,
      sample.rtl,
    );
    await page.setContent(html);
    const pdf = await page.pdf({ format: 'A4' });
    // pdfjs-dist is a dependency of the mobile app only, so resolve it from there.
    const fromMobile = createRequire(path.join(__dirname, '../../mobile/package.json'));
    const pdfjs = (await import(
      pathToFileURL(fromMobile.resolve('pdfjs-dist/legacy/build/pdf.mjs')).href
    )) as typeof import('pdfjs-dist');
    const doc = await pdfjs.getDocument({ data: new Uint8Array(pdf) }).promise;
    const content = await (await doc.getPage(1)).getTextContent();
    const text = content.items
      .map((item) => ('str' in item ? item.str : ''))
      .join(' ')
      .normalize('NFKC');
    expect(text).not.toContain('?');
    // Shaped Arabic extracts as presentation forms in visual order (NFKC maps them back); every letter must survive.
    for (const letter of new Set(sample.text.replace(/\s/g, ''))) expect(text).toContain(letter);
    expect(text).toContain('1,250.50');
  });
}
