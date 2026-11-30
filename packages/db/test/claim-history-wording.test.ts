/**
 * What the history and the "Not confirmed" push say about a claim
 * (20270126090000_claim_history_wording_and_declined_link).
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from 'pg';

import { connect, seedGroup } from './helpers';

let client: Client;
beforeAll(async () => {
  client = await connect();
});
afterAll(async () => {
  await client.end();
});

async function as<T>(profileId: string | undefined, run: () => Promise<T>): Promise<T> {
  await client.query(`SELECT set_config('request.jwt.claims', $1, false)`, [
    JSON.stringify({ sub: profileId, role: 'authenticated' }),
  ]);
  try {
    return await run();
  } finally {
    await client.query(`SELECT set_config('request.jwt.claims', '', false)`);
  }
}

async function claimThenApprove(backdateClaim: boolean, approve = true) {
  const { groupId, memberIds, profileIds } = await seedGroup(client, {
    memberCount: 2,
    ghostCount: 1,
  });
  const claim = await as(profileIds[1], async () => {
    const { rows } = await client.query('SELECT public.waves_claim_member_as_me($1) AS v', [
      memberIds[2],
    ]);
    return rows[0].v as { claim_id: string };
  });
  // A claim made at the invite link comes before the person's own row exists.
  if (backdateClaim) {
    await client.query(
      `UPDATE public.member_claims SET created_at = now() - interval '1 hour' WHERE id = $1`,
      [claim.claim_id],
    );
  }
  await as(profileIds[0], () =>
    client.query('SELECT public.waves_decide_member_claim($1, $2)', [claim.claim_id, approve]),
  );
  return { groupId, claimId: claim.claim_id, requester: profileIds[1] };
}

describe('claim history wording', () => {
  it('says "this is me" when the person asked from inside the group', async () => {
    const { groupId } = await claimThenApprove(false);
    const { rows } = await client.query(
      `SELECT payload->>'via' AS via FROM public.activity_log WHERE group_id = $1 AND verb = 'claimed'`,
      [groupId],
    );
    expect(rows.map((r) => r.via)).toEqual(['this_is_me']);
  });

  it('says invite link when the claim came first and they joined as themselves while it waited', async () => {
    const { groupId } = await claimThenApprove(true);
    const { rows } = await client.query(
      `SELECT payload->>'via' AS via FROM public.activity_log WHERE group_id = $1 AND verb = 'claimed'`,
      [groupId],
    );
    expect(rows.map((r) => r.via)).toEqual(['invite_link']);
  });

  it('links the "Not confirmed" push to the join explainer', async () => {
    const { groupId } = await claimThenApprove(false, false);
    const { rows } = await client.query(
      `SELECT deep_link AS url FROM public.notifications WHERE group_id = $1 AND kind = 'ghost_claim_declined'`,
      [groupId],
    );
    expect(rows.map((r) => r.url)).toEqual(['/join?declined=1']);
  });
});
