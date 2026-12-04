import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { companyError, companyErrorCode, companyErrorText, COMPANY_ERRORS } from '@waves/core';

const MIGRATIONS = join(__dirname, '../prisma/migrations');

/** Every code RAISEd by a function with "company" in its name, in any migration. */
function raisedCodes(): Map<string, string> {
  const found = new Map<string, string>();
  for (const dir of readdirSync(MIGRATIONS)) {
    let sql: string;
    try {
      sql = readFileSync(join(MIGRATIONS, dir, 'migration.sql'), 'utf8');
    } catch {
      continue;
    }
    for (const part of sql.split(/CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+/i).slice(1)) {
      const name = /^([\w."]+)/.exec(part)?.[1] ?? '';
      if (!/company/i.test(name)) continue;
      for (const m of part.matchAll(/RAISE\s+EXCEPTION\s+'([^']*)'/g)) {
        const code = companyErrorCode(m[1]);
        if (code) found.set(code, `${dir} ${name}`);
      }
    }
  }
  return found;
}

describe('company error map', () => {
  it('has an entry for every code a company function raises', () => {
    const raised = raisedCodes();
    expect(raised.size).toBeGreaterThan(50);
    const missing = [...raised].filter(([code]) => !COMPANY_ERRORS[code]);
    expect(missing, 'add these to COMPANY_ERRORS in packages/core/src/company/errors.ts').toEqual(
      [],
    );
  });

  it('reads the code before a detail', () => {
    expect(companyErrorCode('OVERPAYMENT: a payment cannot exceed')).toBe('OVERPAYMENT');
    expect(companyErrorCode('could not patch x')).toBe('');
    expect(companyError('STALE_VERSION')?.fix).toBe('refetch');
    expect(companyError('NOT_ALLOWED')?.fix).toBe('drop');
    expect(companyError('NOPE')).toBeNull();
  });

  it('says every reason in all four languages', () => {
    for (const code of Object.keys(COMPANY_ERRORS)) {
      const en = companyErrorText(code, 'en');
      expect(en).toBeTruthy();
      for (const lang of ['ta', 'hi', 'ar']) {
        const text = companyErrorText(code, lang);
        expect(text).toBeTruthy();
        expect(text).not.toBe(en);
      }
    }
  });
});
