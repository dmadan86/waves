import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { GROUP_REALTIME_TABLES } from '@/lib/groupRealtimeTables';

describe('group realtime', () => {
  it('listens to comments, and the table is published', () => {
    expect(GROUP_REALTIME_TABLES).toContain('expense_comments');
    const dir = join(__dirname, '../../../packages/db/prisma/migrations');
    const sql = readFileSync(
      join(dir, '20261227090000_realtime_expense_comments/migration.sql'),
      'utf8',
    );
    expect(sql).toContain('ADD TABLE public.expense_comments');
  });

  it('listens to company tasks and complaints, and they are published', () => {
    const dir = join(__dirname, '../../../packages/db/prisma/migrations');
    const sql = readFileSync(
      join(dir, '20270418090000_realtime_company_work/migration.sql'),
      'utf8',
    );
    for (const table of ['company_work_tasks', 'company_tickets', 'company_attendance']) {
      expect(GROUP_REALTIME_TABLES).toContain(table);
      expect(sql).toContain(`'${table}'`);
    }
  });
});
