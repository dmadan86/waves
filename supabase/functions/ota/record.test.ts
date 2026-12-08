/** ota adoption log: what is recorded, and that a failing log never changes the answer. */

import { describe, expect, it } from 'vitest';

import { handleOta, type OtaCheckin, type OtaDeps } from './handler.ts';

const UPDATE_ID = '11111111-2222-4333-8444-555555555555';
const DIR = 'ota/1.3.1/production/android';
const MANIFEST = '{"id":"x"}';
const files: Record<string, string> = {
  [`${DIR}/latest.json`]: JSON.stringify({
    updateId: UPDATE_ID,
    message: 'fix',
    createdAt: '2026-12-07T00:00:00Z',
  }),
  [`${DIR}/${UPDATE_ID}/manifest.json`]: MANIFEST,
};
const getText = (key: string) => Promise.resolve(files[key] ?? null);

const ask = (deps: OtaDeps, extra: Record<string, string> = {}) =>
  handleOta(
    new Request('https://x.test/ota', {
      headers: {
        'expo-platform': 'android',
        'expo-runtime-version': '1.3.1',
        'expo-channel-name': 'production',
        'eas-client-id': 'client-1',
        'expo-current-update-id': 'cur',
        'expo-embedded-update-id': 'emb',
        ...extra,
      },
    }),
    deps,
  );

describe('ota adoption log', () => {
  it('records the check from the headers and the published pointer', async () => {
    const seen: OtaCheckin[] = [];
    const response = await ask({
      getText,
      record: (c) => {
        seen.push(c);
        return Promise.resolve();
      },
    });
    expect(response.status).toBe(200);
    expect(seen).toEqual([
      {
        clientId: 'client-1',
        platform: 'android',
        runtime: '1.3.1',
        channel: 'production',
        currentUpdateId: 'cur',
        embeddedUpdateId: 'emb',
        latestUpdateId: UPDATE_ID,
        latestMessage: 'fix',
        latestCreatedAt: '2026-12-07T00:00:00Z',
      },
    ]);
  });

  it('records nothing without a client id', async () => {
    let calls = 0;
    const record = () => {
      calls += 1;
      return Promise.resolve();
    };
    const request = new Request('https://x.test/ota', {
      headers: { 'expo-platform': 'android', 'expo-runtime-version': '1.3.1' },
    });
    await handleOta(request, { getText, record });
    expect(calls).toBe(0);
  });

  it('a rejecting or throwing log never changes the response', async () => {
    const rejects: OtaDeps['record'] = () => Promise.reject(new Error('db down'));
    const throws: OtaDeps['record'] = () => {
      throw new Error('sync boom');
    };
    for (const record of [rejects, throws]) {
      const response = await ask({ getText, record });
      expect(response.status).toBe(200);
      expect(await response.text()).toContain(MANIFEST);
    }
  });

  it('records update ids in lowercase, the way the handler compares them', async () => {
    const seen: OtaCheckin[] = [];
    await ask(
      {
        getText,
        record: (c) => {
          seen.push(c);
          return Promise.resolve();
        },
      },
      { 'expo-current-update-id': 'ABC-Cur', 'expo-embedded-update-id': 'EMB' },
    );
    expect(seen[0]?.currentUpdateId).toBe('abc-cur');
    expect(seen[0]?.embeddedUpdateId).toBe('emb');
  });

  it('hands the pending log to waitUntil without awaiting it', async () => {
    const kept: Promise<unknown>[] = [];
    let settle: () => void = () => {};
    const pending = new Promise<void>((resolve) => {
      settle = resolve;
    });
    const response = await ask({ getText, record: () => pending, waitUntil: (p) => kept.push(p) });
    expect(response.status).toBe(200);
    expect(kept).toHaveLength(1);
    settle();
    await kept[0];
  });
});
