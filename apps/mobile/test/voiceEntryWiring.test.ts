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

  it('Add more on the review joins new entries to the list, and never hands off over unsaved ones', () => {
    expect(screen).toContain('testID="entry-add-more"');
    expect(screen).toContain('[...drafts, ...parsed.drafts]');
    expect(screen).toContain('ingest(said, info.alternatives ?? [], true)');
    expect(screen).toContain('setError(s.errSaveFirst)');
  });

  it('the saved card lists each saved entry, only those still saved after an undo', () => {
    expect(screen).toContain('items: ready.filter((draft) => landed.has(draft.key))');
    const review = src('components/voiceEntry/EntryReview.tsx');
    expect(review).toContain('batch.items.filter((item) => kept.has(item.key))');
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

describe('the compact agent confirm', () => {
  it('puts the group back when the edit sheet closes without saving', () => {
    const panel = src('components/VoiceAgentPanel.tsx');
    expect(panel).toMatch(/setEditing\(false\);[\s\S]{0,200}setGroupId\(initialGroupId\)/);
  });
});

describe('the mic entry consent', () => {
  it('holds the mic for consent and shows the consent sheet', () => {
    const screen = src('components/voiceEntry/VoiceEntryScreen.tsx');
    expect(screen).toContain('autoStart={!micHold}');
    expect(screen).toContain('<VoiceConsentSheet');
  });
});
