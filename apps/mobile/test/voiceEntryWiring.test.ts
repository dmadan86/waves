import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const src = (path: string): string => readFileSync(join(__dirname, '../src', path), 'utf8');

describe('the mic entry flow is wired', () => {
  const screen = src('components/voiceEntry/VoiceEntryScreen.tsx');

  it('serves /voice, and the old command assistant lives at /voice-assistant', () => {
    expect(src('app/voice.tsx')).toContain('VoiceEntryScreen');
    expect(src('app/_layout.tsx')).toContain('name="voice-assistant"');
    expect(src('lib/tabBar.ts')).toContain("'voice-assistant'");
  });

  it('hands commands to the assistant with an issued link nonce', () => {
    expect(screen).toContain("pathname: '/voice-assistant'");
    expect(screen).toContain('issueLinkNonce(hn)');
    expect(screen).toContain("parsed.kind === 'command'");
  });

  it('counts a voice expense only when one was written, and undoes by really removing it', () => {
    expect(screen).toContain("noteWow('voice_expense')");
    expect(screen).toMatch(/write\.kind === 'expense'/);
    expect(screen).toContain('undoBatch(batch, writer.remove)');
    const writer = src('hooks/voice/useEntryWriter.ts');
    expect(writer).toContain('MutationKind.ExpenseDelete');
    expect(writer).toContain('deletePersonal.mutateAsync');
  });

  it('never prints a refusal from the server', () => {
    expect(screen).not.toMatch(/refused/i);
    expect(screen).toContain('s.errSave');
  });
});
