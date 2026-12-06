import { describe, expect, it } from 'vitest';
import { filterCompanyFiles, normaliseLinkUrl, uploadMime, visibilityChoices } from '@waves/core';

import { filesStrings } from '../src/lib/company/b57Strings';
import { parseFiles, parseFolders } from '../src/lib/company/filesRows';

describe('company files rows', () => {
  it('drops deleted rows and sorts folders by name, files newest first', () => {
    const folders = parseFolders([
      { id: 'b', name: 'Zed', visibility: 'owners', created_by: 'm1' },
      { id: 'a', name: 'Alpha', visibility: 'everyone', created_by: 'm1' },
      { id: 'c', name: 'Gone', visibility: 'everyone', created_by: 'm1', deleted_at: 'x' },
    ]);
    expect(folders.map((f) => f.id)).toEqual(['a', 'b']);
    const files = parseFiles([
      {
        id: '1',
        kind: 'file',
        name: 'a.pdf',
        visibility: 'everyone',
        created_by: 'm',
        created_at: '2026-01-01',
      },
      {
        id: '2',
        kind: 'link',
        name: 'l',
        url: 'https://x.io',
        visibility: 'managers',
        created_by: 'm',
        created_at: '2026-02-01',
      },
    ]);
    expect(files.map((f) => f.id)).toEqual(['2', '1']);
    expect(files[1]?.sizeBytes).toBe(0);
  });

  it('keeps a manager from hiding an item from themself and only opens web links', () => {
    expect(visibilityChoices('manager')).not.toContain('owners');
    expect(normaliseLinkUrl('javascript:alert(1)')).toBeNull();
    expect(normaliseLinkUrl('example.com/a')).toBe('https://example.com/a');
    expect(uploadMime('x.exe')).toBeNull();
    expect(
      filterCompanyFiles([{ kind: 'link' as const, name: 'Bank' }], 'links', 'ban'),
    ).toHaveLength(1);
  });

  it('has every string in all four languages', () => {
    const keys = Object.keys(filesStrings.en).sort();
    for (const lang of ['ta', 'hi', 'ar'] as const)
      expect(Object.keys(filesStrings[lang]).sort()).toEqual(keys);
    for (const lang of ['ta', 'hi', 'ar'] as const)
      for (const key of keys)
        expect(filesStrings[lang][key as keyof typeof filesStrings.en]).not.toBe('');
  });
});
