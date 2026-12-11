/**
 * A member drawn from a queued add that the server refused (or has not seen
 * yet) must not offer actions that only the server can carry out: the server
 * answers NOT_ALLOWED for a member it does not have, and that read as "Only an
 * admin of this group can do this." to the admin who made the group.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

import { Language, STRINGS_BY_LANGUAGE } from '@/i18n';
import { linkReasonText } from '@/lib/linkMember';
import {
  canActOnServer,
  canRetryRefusedAdd,
  memberSaveState,
  refusedAddText,
} from '@/lib/memberSaveState';

vi.mock('expo-localization', () => ({ getLocales: () => [{ languageCode: 'en' }] }));

const t = STRINGS_BY_LANGUAGE[Language.En];

describe('memberSaveState', () => {
  it('reads a server row as saved', () => {
    expect(memberSaveState({})).toBe('saved');
    expect(memberSaveState({ pending: false })).toBe('saved');
    expect(canActOnServer({})).toBe(true);
  });

  it('reads a queued add as pending until the server answers', () => {
    expect(memberSaveState({ pending: true, refused: null })).toBe('pending');
    expect(canActOnServer({ pending: true })).toBe(false);
  });

  it('reads a refused add as refused, not as a member', () => {
    const member = { pending: true, refused: { code: 'COUPLE_FULL', message: 'COUPLE_FULL' } };
    expect(memberSaveState(member)).toBe('refused');
    expect(canActOnServer(member)).toBe(false);
  });
});

describe('refused add wording and ways out', () => {
  const refusal = (code: string, message = code) => ({ code, message });

  it('says a full couple in plain words and does not offer a retry that cannot work', () => {
    expect(refusedAddText(refusal('COUPLE_FULL'), t)).toBe(t.people.memberRefusedCoupleFull);
    expect(canRetryRefusedAdd(refusal('COUPLE_FULL'))).toBe(false);
  });

  it('knows a full couple worded by the sync function too', () => {
    // dbRefusal sends VALIDATION_FAILED with the raised code as the message.
    const worded = refusal('VALIDATION_FAILED', 'COUPLE_FULL');
    expect(refusedAddText(worded, t)).toBe(t.people.memberRefusedCoupleFull);
    expect(canRetryRefusedAdd(worded)).toBe(false);
  });

  it('uses the sync banner wording for any other refusal, never the raw text', () => {
    expect(refusedAddText(refusal('NOT_A_MEMBER'), t)).toBe(t.sync.refusal.notMember);
    expect(refusedAddText(refusal('SOMETHING_NEW'), t)).toBe(t.sync.refusal.generic);
  });

  it('offers a retry only where sending again could pass', () => {
    expect(canRetryRefusedAdd(refusal('SOMETHING_NEW'))).toBe(true);
    expect(canRetryRefusedAdd(refusal('NOT_ALLOWED'))).toBe(false);
    expect(canRetryRefusedAdd(refusal('NOT_A_MEMBER'))).toBe(false);
  });
});

describe('NOT_ALLOWED for an admin', () => {
  it('does not tell a local admin that only an admin can do this', () => {
    expect(linkReasonText('NOT_ALLOWED', t, { viewerIsAdmin: true })).toBe(t.link.notSavedYet);
  });

  it('keeps the admin wording for everybody else', () => {
    expect(linkReasonText('NOT_ALLOWED', t)).toBe(t.link.notAllowed);
    expect(linkReasonText('NOT_ALLOWED', t, { viewerIsAdmin: false })).toBe(t.link.notAllowed);
  });

  it('has the new wording in every language', () => {
    for (const language of Object.values(Language)) {
      const strings = STRINGS_BY_LANGUAGE[language];
      expect(strings.link.notSavedYet).toBeTruthy();
      expect(strings.people.memberRefused).toBeTruthy();
      expect(strings.people.memberNotSaved).toBeTruthy();
      expect(strings.newGroupForm.coupleFull).toContain('{type}');
    }
  });
});

describe('the member page', () => {
  const page = readFileSync(
    join(__dirname, '..', 'src', 'app', 'group', '[id]', 'member', '[memberId].tsx'),
    'utf8',
  );

  it('offers the server actions only for a member the server has', () => {
    expect(page).toMatch(
      /const manageRows: SettingsRow\[\] = saveState === 'saved' \? serverRows : \[\];/,
    );
  });

  it('reads NOT_ALLOWED with what this phone knows about the viewer', () => {
    expect(page).not.toMatch(/linkReasonText\(verdict\.reason, t\)/);
    expect(page).toMatch(/linkReasonText\(verdict\.reason, t, \{ viewerIsAdmin: iAmAdmin \}\)/);
  });

  it('lets a refused add be let go from the page', () => {
    expect(page).toMatch(/discardQueued\(queued\)/);
  });

  it('lets the Manage descriptions wrap to two lines', () => {
    expect(page).toMatch(/rows=\{manageRows\} lines=\{2\}/);
  });
});
