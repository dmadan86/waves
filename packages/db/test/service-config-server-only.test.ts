/** Audit L20: a signed-in user cannot read service_config. */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from 'pg';

import { asRole, connect, seedGroup } from './helpers.js';

let client: Client;
let profileId: string;

beforeAll(async () => {
  client = await connect();
  profileId = (await seedGroup(client, { memberCount: 1, name: 'Config' })).profileIds[0] as string;
});

afterAll(async () => {
  await client?.end();
});

describe('service_config', () => {
  it('is not readable by a signed-in user', async () => {
    await asRole(client, 'authenticated', { role: 'authenticated', sub: profileId }, async () => {
      await expect(client.query('SELECT key FROM service_config')).rejects.toThrow(
        /permission denied/,
      );
    });
  });
});
