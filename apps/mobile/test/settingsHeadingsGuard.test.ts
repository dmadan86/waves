/**
 * Settings-type screens use the one SectionHeader for section titles, and the one
 * Divider (1px, theme.color.border) between rows, never after the last row.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const SRC = join(process.cwd(), 'src');
const SCREENS = [
  'app/group/[id]/settings.tsx',
  'app/settings/account.tsx',
  'app/settings/notifications.tsx',
  'app/settings/privacy.tsx',
  'app/settings/backup.tsx',
  'app/settings/import.tsx',
  'app/settings/security.tsx',
  'app/settings/data.tsx',
  'app/settings/sync.tsx',
  'app/profile.tsx',
  'components/SettingsSection.tsx',
  'components/company/CompanySettingsTop.tsx',
];

describe('settings screens', () => {
  for (const file of SCREENS) {
    const text = readFileSync(join(SRC, file), 'utf8');
    it(`${file}: no hand-drawn section titles`, () => {
      // A Text that is a section title carries accessibilityRole="header" and its own weight.
      expect(text).not.toMatch(/function (SectionTitle|SectionHead)\b/);
      expect(text).not.toMatch(
        /<Text\s+accessibilityRole="header"\s+style=\{\{[^}]*fontWeight: '[6-8]00'/,
      );
    });
    it(`${file}: row titles use the standard ListRow weight`, () => {
      // A row title is set by ListRow; a Text beside it must not pick its own bold weight.
      expect(text).not.toMatch(
        /<Text variant="subheading"(?![^>]*tone=)[^>]*>\{t\.(backup|group)\.\w+\}<\/Text>/,
      );
      expect(text).not.toMatch(/ListRow as PlainListRow/);
    });
    it(`${file}: one divider style, none after the last row`, () => {
      expect(text).not.toMatch(
        /height: StyleSheet\.hairlineWidth,\s*backgroundColor: theme\.color\.border/,
      );
      expect(text).not.toMatch(/divider=\{!is\w+\}/);
    });
  }
});
