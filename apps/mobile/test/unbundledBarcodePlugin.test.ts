import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const plugin = require('../plugins/withUnbundledBarcodeScanner.js') as {
  _internals: { injectUnbundledBarcode: (c: string) => string; MARKER: string };
};
const { injectUnbundledBarcode, MARKER } = plugin._internals;

describe('withUnbundledBarcodeScanner', () => {
  const out = injectUnbundledBarcode('android {\n}\n');
  it('excludes the bundled model and adds the Play services one', () => {
    expect(out).toContain("exclude group: 'com.google.mlkit', module: 'barcode-scanning'");
    expect(out).toContain('play-services-mlkit-barcode-scanning');
  });
  it('is idempotent', () => {
    expect(injectUnbundledBarcode(out)).toBe(out);
    expect(out.split(MARKER)).toHaveLength(2);
  });
});
