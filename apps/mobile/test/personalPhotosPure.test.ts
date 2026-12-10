import { describe, expect, it } from 'vitest';

import {
  extForMime,
  isLocalReceiptRef,
  localPhotoFileName,
  localReceiptRef,
  looksLikeImage,
  migrationDone,
  mimeForLocalRef,
  parsePendingMoves,
  PENDING_GIVE_UP_MS,
  pendingPhotoStep,
  planPhotoMigration,
  receiptView,
  stillOnServerKey,
  withLocalRef,
  type PendingPhotoMove,
  type PhotoRecord,
} from '@/lib/personalPhotosPure';

const OWNER = 'u1';
const SERVER = 'personal/u1/f1.jpg';
const LOCAL = 'local:0a1b2c3d-4e5f.jpg';
const NOW = 1_800_000_000_000;

const txn = (id: string, receiptKey: unknown, extra: Partial<PhotoRecord> = {}): PhotoRecord => ({
  id,
  record_kind: 'txn',
  deleted_at: null,
  data: { amount: '100', note: 'x', unknownFutureField: 7, receiptKey },
  ...extra,
});

const move = (over: Partial<PendingPhotoMove> = {}): PendingPhotoMove => ({
  ownerId: OWNER,
  recordId: 't1',
  serverKey: SERVER,
  localRef: LOCAL,
  cmid: 'c1',
  at: NOW,
  ...over,
});

describe('local refs', () => {
  it('names a phone photo by an opaque id and extension, never a path', () => {
    const ref = localReceiptRef('0a1b2c3d-4e5f', 'image/png');
    expect(ref).toBe('local:0a1b2c3d-4e5f.png');
    expect(isLocalReceiptRef(ref)).toBe(true);
    expect(localPhotoFileName(ref)).toBe('0a1b2c3d-4e5f.png');
    expect(mimeForLocalRef(ref)).toBe('image/png');
    expect(mimeForLocalRef(LOCAL)).toBe('image/jpeg');
    for (const bad of ['local:../x.jpg', 'local:a/b.jpg', 'local:short.jpg', SERVER, '', null]) {
      expect(isLocalReceiptRef(bad)).toBe(false);
      expect(localPhotoFileName(bad)).toBeNull();
    }
    expect(() => localReceiptRef('../../etc')).toThrow();
    expect(extForMime('image/webp')).toBe('webp');
    expect(extForMime(undefined)).toBe('jpg');
  });

  it('a phone photo shows here, or "on another phone"; an old one still reads from the server', () => {
    expect(receiptView(OWNER, LOCAL, true)).toBe('local');
    expect(receiptView(OWNER, LOCAL, false)).toBe('elsewhere');
    expect(receiptView(OWNER, SERVER, false)).toBe('server');
    expect(receiptView('u2', SERVER, false)).toBe('none');
    expect(receiptView(OWNER, null, false)).toBe('none');
  });

  it('only a real image counts as a saved photo', () => {
    const pad = (head: number[]) => new Uint8Array([...head, ...new Array(12).fill(0)]);
    expect(looksLikeImage(pad([0xff, 0xd8, 0xff]))).toBe(true);
    expect(looksLikeImage(pad([0x89, 0x50, 0x4e, 0x47]))).toBe(true);
    expect(
      looksLikeImage(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50])),
    ).toBe(true);
    expect(looksLikeImage(new TextEncoder().encode('<?xml version="1.0"?><Error>'))).toBe(false);
    expect(looksLikeImage(new Uint8Array())).toBe(false);
  });
});

describe('planning the move off the server', () => {
  it("takes live txns on the owner's own server key, and nothing else", () => {
    const records = [
      txn('t1', SERVER),
      txn('t2', LOCAL),
      txn('t3', 'personal/u2/f.jpg'),
      txn('t4', null),
      txn('t5', 'personal/u1/f5.jpg', { deleted_at: '2026-01-01' }),
      txn('t6', 'personal/u1/f6.jpg', { record_kind: 'loan' }),
      txn('t7', 'personal/u1/f7.jpg'),
      txn('t8', 'personal/u1/f8.jpg'),
    ];
    const plan = planPhotoMigration(OWNER, records, [move({ recordId: 't7' })], new Set(['t8']));
    expect(plan).toEqual([{ recordId: 't1', serverKey: SERVER }]);
  });

  it("another owner's pending move does not hold this owner's entry", () => {
    const plan = planPhotoMigration(OWNER, [txn('t1', SERVER)], [move({ ownerId: 'u2' })]);
    expect(plan).toHaveLength(1);
  });

  it('rewrites only the photo ref, keeping every other field (even ones it does not know)', () => {
    const data = txn('t1', SERVER).data;
    expect(withLocalRef(data, LOCAL)).toEqual({ ...data, receiptKey: LOCAL });
    expect(data.receiptKey).toBe(SERVER);
  });

  it('drops the copy if the entry changed during the download', () => {
    expect(stillOnServerKey(txn('t1', SERVER), SERVER)).toBe(true);
    expect(stillOnServerKey(txn('t1', 'personal/u1/other.jpg'), SERVER)).toBe(false);
    expect(stillOnServerKey(txn('t1', null), SERVER)).toBe(false);
    expect(stillOnServerKey(txn('t1', SERVER, { deleted_at: 'x' }), SERVER)).toBe(false);
    expect(stillOnServerKey(undefined, SERVER)).toBe(false);
  });

  it('is done only with nothing left to move and nothing in flight for this owner', () => {
    expect(migrationDone(OWNER, [], [])).toBe(true);
    expect(migrationDone(OWNER, [], [move({ ownerId: 'u2' })])).toBe(true);
    expect(migrationDone(OWNER, [], [move()])).toBe(false);
    expect(migrationDone(OWNER, [{ recordId: 't1', serverKey: SERVER }], [])).toBe(false);
  });
});

describe('finishing a move: the server copy goes only once the entry points at the local one', () => {
  const queued = [{ clientMutationId: 'c1' }];
  const refusedQueued = [{ clientMutationId: 'c1', rejection: { code: 'x' } }];

  it('waits while the update is queued, even if the entry already shows the local ref', () => {
    expect(pendingPhotoStep(move(), queued, txn('t1', LOCAL), NOW)).toBe('wait');
    expect(pendingPhotoStep(move(), refusedQueued, txn('t1', LOCAL), NOW)).toBe('wait');
  });

  it('commits (server copy deleted) once the landed entry points at the local copy', () => {
    expect(pendingPhotoStep(move(), [], txn('t1', LOCAL), NOW)).toBe('commit');
  });

  it('never commits a refused update the entry still shows', () => {
    expect(pendingPhotoStep(move(), [], txn('t1', LOCAL), NOW, new Set(['c1']))).toBe('wait');
  });

  it('rolls back (server copy kept) when refused and the entry is on the server key', () => {
    expect(pendingPhotoStep(move(), [], txn('t1', SERVER), NOW, new Set(['c1']))).toBe('rollback');
  });

  it('waits for the entry to catch up, and gives up only after a week', () => {
    expect(pendingPhotoStep(move(), [], txn('t1', SERVER), NOW + 1000)).toBe('wait');
    expect(pendingPhotoStep(move(), [], txn('t1', SERVER), NOW + PENDING_GIVE_UP_MS + 1)).toBe(
      'rollback',
    );
    expect(pendingPhotoStep(move(), [], undefined, NOW + 1000)).toBe('wait');
    expect(pendingPhotoStep(move(), [], undefined, NOW + PENDING_GIVE_UP_MS + 1)).toBe('rollback');
  });

  it('frees both copies when nothing refers to them any more', () => {
    expect(pendingPhotoStep(move(), [], txn('t1', LOCAL, { deleted_at: 'x' }), NOW)).toBe(
      'orphaned',
    );
    expect(pendingPhotoStep(move(), [], txn('t1', null), NOW)).toBe('orphaned');
    // Another phone moved it first: its own local ref won.
    expect(pendingPhotoStep(move(), [], txn('t1', 'local:ffffffff-0000.jpg'), NOW)).toBe(
      'orphaned',
    );
  });

  it('never chooses a step that deletes the copy the entry points at', () => {
    const records = [
      txn('t1', SERVER),
      txn('t1', LOCAL),
      txn('t1', null),
      txn('t1', LOCAL, { deleted_at: 'x' }),
      undefined,
    ];
    for (const record of records) {
      for (const q of [[], queued, refusedQueued]) {
        for (const now of [NOW, NOW + PENDING_GIVE_UP_MS + 1]) {
          for (const rejected of [new Set<string>(), new Set(['c1'])]) {
            const step = pendingPhotoStep(move(), q, record, now, rejected);
            const live = record && record.deleted_at === null ? record.data.receiptKey : null;
            const deletesServer = step === 'commit' || step === 'orphaned';
            const deletesLocal = step === 'rollback' || step === 'orphaned';
            if (live === SERVER) expect(deletesServer).toBe(false);
            if (live === LOCAL) expect(deletesLocal).toBe(false);
          }
        }
      }
    }
  });

  it('reads back only well-formed pending moves', () => {
    expect(parsePendingMoves(JSON.stringify([move(), { ...move(), localRef: '../x' }, 3]))).toEqual(
      [move()],
    );
    expect(parsePendingMoves('not json')).toEqual([]);
    expect(parsePendingMoves(null)).toEqual([]);
  });
});
