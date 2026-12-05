/**
 * A voice clip recorded on the watch: decoding the file event, and turning a
 * transcript (free) or the voice-agent's response (Pro) into captures plus the
 * line the watch shows. Same safety as `voiceAdd`: unassigned captures only,
 * and a payer who is someone else is refused.
 */

import { describe, expect, it, vi } from 'vitest';

import type { VoiceAgentResponse } from '@waves/core';

import {
  captureDay,
  captureWhere,
  outcomeFromAgent,
  outcomeFromTranscript,
  parseWatchClip,
  placeForCapture,
  processClip,
  type ClipContext,
  type ClipDeps,
} from '@/lib/watch/voiceClipPure';

const ctx: ClipContext = {
  groups: [{ id: 'g1', name: 'Goa trip' }],
  defaultCurrency: 'INR',
  locale: 'en-IN',
};

const quota = { used: 1, limit: 10, tier: 'free' } as const;

function agent(
  actions: VoiceAgentResponse['actions'],
  extra: Partial<VoiceAgentResponse> = {},
): VoiceAgentResponse {
  return { schemaVersion: 1, transcript: '', actions, quota, ...extra };
}

describe('parseWatchClip', () => {
  const metadata = { t: 'voiceClip', id: 'c1', durationMs: 3000, version: 1 };

  it('decodes a clip file event', () => {
    expect(parseWatchClip({ uri: 'file:///c/a.m4a', metadata })).toEqual({
      id: 'c1',
      durationMs: 3000,
      uri: 'file:///c/a.m4a',
      where: { on: undefined, lat: undefined, lng: undefined },
    });
  });

  it('rejects other kinds, bad metadata and a missing uri', () => {
    expect(
      parseWatchClip({ uri: 'file:///c/a.m4a', metadata: { ...metadata, t: 'quickAdd' } }),
    ).toBeNull();
    expect(parseWatchClip({ uri: 'file:///c/a.m4a', metadata: { t: 'voiceClip' } })).toBeNull();
    expect(parseWatchClip({ uri: '', metadata })).toBeNull();
    expect(
      parseWatchClip({ uri: 'file:///c/a.m4a', metadata: { ...metadata, version: 2 } }),
    ).toBeNull();
    expect(parseWatchClip(null)).toBeNull();
  });
});

describe('outcomeFromTranscript (free path)', () => {
  it('turns a spoken expense into a capture and an "added" line', () => {
    const out = outcomeFromTranscript('8000 for Renny', ctx);
    expect(out.captures).toHaveLength(1);
    expect(out.captures[0]?.amountMinor).toBe(800000n);
    expect(out.result.status).toBe('added');
    expect(out.result.text).toContain('8,000');
    expect(out.rawText).toBe('8000 for Renny');
  });

  it('tags the capture with the group the sentence names, and only then', () => {
    expect(
      outcomeFromTranscript('500 for dinner in Goa trip', ctx).captures[0]?.targetGroupId,
    ).toBe('g1');
    expect(outcomeFromTranscript('500 for dinner', ctx).captures[0]?.targetGroupId).toBeUndefined();
  });

  it('saves a sentence with no amount to Review as "amount unknown"', () => {
    const out = outcomeFromTranscript('hello there', ctx);
    expect(out.captures).toEqual([{ amountMinor: 0n, currency: 'INR', note: 'hello there' }]);
    expect(out.result).toEqual({ status: 'review', text: 'hello there' });
  });

  it('reports silence as nothing heard', () => {
    expect(outcomeFromTranscript('   ', ctx).result).toMatchObject({
      status: 'error',
      error: 'nothing-heard',
    });
  });

  it("does not book money someone else paid as the wearer's", () => {
    const out = outcomeFromTranscript('Madan paid 500 for dinner', {
      ...ctx,
      groups: [],
    });
    // Saved as the sentence with no amount: never booked as the wearer's ₹500.
    expect(out.captures).toEqual([
      { amountMinor: 0n, currency: 'INR', note: 'Madan paid 500 for dinner' },
    ]);
    expect(out.result.status).toBe('review');
  });
});

describe('outcomeFromAgent (Pro path)', () => {
  it("saves a personal spend from the agent's own fields", () => {
    const out = outcomeFromAgent(
      agent([
        { type: 'add_personal', description: 'Renny', amountMinor: '800000', currency: 'INR' },
      ]),
      ctx,
    );
    expect(out.captures).toEqual([{ amountMinor: 800000n, currency: 'INR', note: 'Renny' }]);
    expect(out.result.status).toBe('added');
    expect(out.result.text).toContain('Renny');
  });

  it('reports a group expense as review and files it unassigned from the transcript', () => {
    const out = outcomeFromAgent(
      agent(
        [
          {
            type: 'add_expense',
            groupId: 'g1',
            description: 'dinner',
            amountMinor: '120000',
            currency: 'INR',
            paidByMemberId: 'm1',
            split: { mode: 'equal', shares: [{ memberId: 'm1' }, { memberId: 'm2' }] },
          },
        ],
        { transcript: '1200 dinner in Goa trip' },
      ),
      ctx,
    );
    expect(out.result.status).toBe('review');
    expect(out.captures[0]?.amountMinor).toBe(120000n);
  });

  it('runs no write for a settlement and says so', () => {
    const out = outcomeFromAgent(
      agent(
        [
          {
            type: 'record_settlement',
            groupId: 'g1',
            fromMemberId: 'm1',
            toMemberId: 'm2',
            amountMinor: '5000',
            currency: 'INR',
          },
        ],
        { transcript: 'I settled up with Anu' },
      ),
      ctx,
    );
    // No settlement is run; the sentence waits in Review instead.
    expect(out.captures).toEqual([
      { amountMinor: 0n, currency: 'INR', note: 'I settled up with Anu' },
    ]);
    expect(out.result.status).toBe('review');
  });

  it('saves a sentence the agent could not price to Review', () => {
    const out = outcomeFromAgent(
      agent([], { transcript: 'dinner', clarify: 'How much was it?' }),
      ctx,
    );
    expect(out.captures[0]?.amountMinor).toBe(0n);
    expect(out.result).toEqual({ status: 'review', text: 'dinner' });
  });

  it("shows the agent's question only when nothing was heard", () => {
    const out = outcomeFromAgent(agent([], { transcript: ' ', clarify: 'How much was it?' }), ctx);
    expect(out.result).toEqual({ status: 'error', text: 'How much was it?', error: 'clarify' });
  });

  it('ignores a zero or malformed personal amount', () => {
    const out = outcomeFromAgent(
      agent([{ type: 'add_personal', description: 'x', amountMinor: '0', currency: 'INR' }], {
        transcript: 'nothing',
      }),
      ctx,
    );
    // The zero is not booked as ₹0; the sentence goes to Review instead.
    expect(out.captures).toEqual([{ amountMinor: 0n, currency: 'INR', note: 'nothing' }]);
  });
});

describe('processClip', () => {
  const clip = { id: 'c1', durationMs: 4000, uri: 'file:///c/a.m4a', where: {} };
  function deps(over: Partial<ClipDeps> = {}): ClipDeps {
    return {
      agentEnabled: false,
      ctx,
      readBase64: vi.fn(async () => 'AAAA'),
      callAgent: vi.fn(async () => ({ kind: 'error' as const })),
      transcribe: vi.fn(async () => '500 for tea'),
      ...over,
    };
  }

  it('uses on-device transcription and never the agent when Pro is off', async () => {
    const d = deps();
    const out = await processClip(clip, d);
    expect(d.callAgent).not.toHaveBeenCalled();
    expect(d.transcribe).toHaveBeenCalledWith(clip.uri);
    expect(out.result.status).toBe('added');
  });

  it('sends the audio to the agent when Pro is on', async () => {
    const d = deps({
      agentEnabled: true,
      callAgent: vi.fn(async () => ({
        kind: 'ok' as const,
        response: agent([
          { type: 'add_personal', description: 'tea', amountMinor: '50000', currency: 'INR' },
        ]),
      })),
    });
    const out = await processClip(clip, d);
    expect(d.callAgent).toHaveBeenCalledWith({ audioBase64: 'AAAA', durationMs: 4000 });
    expect(d.transcribe).not.toHaveBeenCalled();
    expect(out.captures[0]?.amountMinor).toBe(50000n);
  });

  it('falls back to on-device when the agent is over quota or down', async () => {
    const d = deps({
      agentEnabled: true,
      callAgent: vi.fn(async () => ({ kind: 'quota' as const })),
    });
    const out = await processClip(clip, d);
    expect(d.transcribe).toHaveBeenCalled();
    expect(out.result.status).toBe('added');
  });

  it('falls back when the file cannot be read', async () => {
    const d = deps({
      agentEnabled: true,
      readBase64: vi.fn(async () => {
        throw new Error('gone');
      }),
    });
    expect((await processClip(clip, d)).result.status).toBe('added');
  });

  it('fails when recognition cannot run at all', async () => {
    const out = await processClip(clip, deps({ transcribe: vi.fn(async () => null) }));
    expect(out.result).toMatchObject({ status: 'error', error: 'failed' });
  });
});

describe('captureDay / captureWhere', () => {
  it("books the wearer's day and place, not the phone's at arrival", async () => {
    const phone = vi.fn(async () => ({ lat: 13.08, lng: 80.27, name: null }));
    expect(captureDay({ on: '2026-12-04' }, '2026-12-05')).toBe('2026-12-04');
    expect(await captureWhere({ lat: 12.97, lng: 77.59 }, phone)).toEqual({
      lat: 12.97,
      lng: 77.59,
      name: null,
    });
    expect(phone).not.toHaveBeenCalled();
  });

  it("falls back to the phone's day and place for an older watch", async () => {
    const phone = vi.fn(async () => ({ lat: 13.08, lng: 80.27, name: null }));
    expect(captureDay({}, '2026-12-05')).toBe('2026-12-05');
    expect(await captureWhere({}, phone)).toEqual({ lat: 13.08, lng: 80.27, name: null });
  });
});

describe('placeForCapture', () => {
  const fix = { lat: 1, lng: 2, name: null };
  it('returns the place when granted and quick', async () => {
    expect(await placeForCapture(async () => fix)).toEqual(fix);
  });
  it('is null when not granted, on error, and on timeout', async () => {
    expect(await placeForCapture(async () => null)).toBeNull();
    expect(await placeForCapture(async () => Promise.reject(new Error('x')))).toBeNull();
    expect(await placeForCapture(() => new Promise<typeof fix>(() => {}), 20)).toBeNull();
  });
});
