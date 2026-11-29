import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('company invite sheet wording', () => {
  const src = readFileSync(
    join(__dirname, '..', 'src', 'app', 'group', '[id]', 'invite.tsx'),
    'utf8',
  );
  it('uses company strings for a company group', () => {
    for (const key of [
      'companyShareMessage',
      'companyInviteSubtitle',
      'companyScanToJoin',
      'companyCardScanSubtitle',
      'companyCardStart',
    ])
      expect(src).toContain(`t.people.${key}`);
  });
});
