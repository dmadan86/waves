import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * Screens that save every field at once must never hold defaults as if they
 * were the person's own: after a failed read, one tap would save the defaults
 * over the real choices (a "Nobody" person becomes findable again).
 */
const read = (file: string): string =>
  readFileSync(join(__dirname, '..', 'src', 'app', 'settings', file), 'utf8');

describe('settings that save the whole object', () => {
  it.each([
    ['notifications.tsx', 'DEFAULT_NOTIFICATION_PREFS'],
    ['discovery.tsx', 'DEFAULT_DISCOVERY'],
  ])('%s never starts from defaults and offers a retry', (file, defaults) => {
    const source = read(file);
    expect(source).not.toContain(defaults);
    expect(source).toContain('useLoadedPrefs(');
    expect(source).toContain('onPress={retry}');
  });

  it('delete-account shows the done state before anything after the delete can fail', () => {
    const source = read('delete-account.tsx');
    const deleted = source.indexOf('await deleteMyAccount(');
    const done = source.indexOf('setDone(');
    const signedOut = source.indexOf('await signOut()');
    expect(deleted).toBeGreaterThan(-1);
    expect(done).toBeGreaterThan(deleted);
    expect(signedOut).toBeGreaterThan(done);
  });
});
