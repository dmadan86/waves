/**
 * expense-write — the only way an expense enters the ledger (M1).
 *
 * TDR §4: **never trust client-computed shares.** The client sends the split
 * parameters; this function recomputes the shares with @waves/core and writes
 * those. If the client disagreed, it is told so (`SHARE_MISMATCH`) and repairs
 * itself — the ledger is never the thing that bends.
 *
 * Editing appends a new version (ADR-004); nothing is updated in place.
 * `clientMutationId` makes a replay a no-op (ADR-005).
 */

import {
  buildApplyExpenseArgs,
  parseSplitParams,
  verifyClientShares,
  type CategoryMeta,
  type ExpenseLocation,
  type FxRecord,
  type SplitParams,
} from '../_shared/core.js';
import {
  asCaller,
  asService,
  serveWithCors,
  errorResponse,
  HttpError,
  validReceiptShareUrl,
  json,
  parseMinor,
  requireMembership,
} from '../_shared/auth.ts';
import { applyReconciled, noteLeftOut } from '../_shared/removedMembers.ts';
import { enforceRateLimit } from '../_shared/rateLimit.ts';
import { replayDiffers } from '../_shared/replay.ts';
import { assertAgentMayWrite, finishAgentWrite, reserveAgentWrite } from '../_shared/agent.ts';

interface ExpenseWriteRequest {
  groupId: string;
  /** Omit to create; pass an id to append a new version to that expense. */
  expenseId?: string;
  description: string;
  category?: string | null;
  expenseDate: string;
  currency: string;
  /** Minor units, as a decimal string — JSON has no bigint. */
  amount: string;
  splitParams: SplitParams;
  participants: string[];
  /** memberId → minor units paid, as strings. Must sum to `amount`. */
  payers: Record<string, string>;
  /** Client's own share computation, checked against ours when present. */
  expectedShares?: Record<string, string>;
  notes?: string | null;
  /** How the money moved: cash | credit | debit | forex. Stored verbatim. */
  paymentMethod?: string | null;
  /**
   * A view-only link to the owner's own cloud copy of the receipt (E3). The
   * image never reaches the server — only this optional URL, stored verbatim so
   * group members can open the bill from the owner's own Drive.
   */
  receiptShareUrl?: string | null;
  /** Where the spend happened (A43): a {lat, lng, name} snapshot, set only on
   *  opt-in. Validated to Earth's ranges before it is stored. */
  location?: ExpenseLocation | null;
  /**
   * Denormalised custom-tag display (extends TDR §8), so a member without the
   * author's catalog still renders the tag. Null/omitted for a built-in. Was
   * missing here — a direct write silently lost it while `/sync` kept it.
   */
  categoryMeta?: CategoryMeta | null;
  receiptId?: string | null;
  /** Which sub-event this spend belongs to (`event-organizer.md`); null for an
   *  untagged expense. */
  subEventId?: string | null;
  /** This expense is a vendor deposit with a balance still owing
   *  (`event-organizer.md`). */
  isDeposit?: boolean;
  /** What is still owed, in minor units of `currency`. Null unless `isDeposit`. */
  balanceDueMinor?: string | null;
  /** When the balance above is due (ISO date). Null unless `isDeposit`. */
  balanceDueDate?: string | null;
  /** The time of day the person chose (ISO instant); omitted keeps the stored one. */
  occurredAt?: string | null;
  /** "Paid to"; omitted keeps the stored one, '' clears it. */
  payee?: string | null;
  /** "Work expense (to claim)"; omitted keeps the stored one. */
  reimbursable?: boolean | null;
  /**
   * The rate used, when the expense is not in the group's currency (ADR-003).
   * Stored as an exact rational so the conversion can be reproduced a year
   * later. The server checks its direction; it does not invent one.
   */
  fx?: FxRecord | null;
  /**
   * The version the client edited (ADR-004 / TDR §4.4). Set only for an edit;
   * lets the server turn a concurrent edit into a logged conflict rather than a
   * silent overwrite. Was missing here — the direct edit path skipped the very
   * conflict check `/sync` performs.
   */
  baseVersionNo?: number | null;
  /**
   * Refuse the edit (409 STALE_REVISION) when `baseVersionNo` is no longer the
   * current version, even if the other edit lands while this one is being
   * written. The developer API sends it; the app does not, and its later edit wins.
   */
  refuseStaleBase?: boolean;
  clientMutationId: string;
}

/** Refuses a stale base inside the writing transaction; `waves_apply_expense` lets the later edit win. */
const APPLY_AT_VERSION = 'waves_apply_expense_at_version';

/** PostgREST's answer for a function this database does not have yet, and only for that one. */
const notMigratedYet = (error: { code?: string; message: string } | null): boolean =>
  error?.code === 'PGRST202' && error.message.includes(`public.${APPLY_AT_VERSION}`);

serveWithCors(async (request) => {
  // Set once the assistant's allowance is reserved; run on any failure so a refused write does not eat the day's cap.
  let release: () => Promise<void> = async () => {};
  try {
    if (request.method !== 'POST') {
      throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'Use POST');
    }

    const body = (await request.json()) as ExpenseWriteRequest;
    const refuseStale = body.refuseStaleBase === true;
    if (refuseStale && !Number.isInteger(body.baseVersionNo)) {
      throw new HttpError(400, 'VALIDATION_FAILED', 'refuseStaleBase needs a baseVersionNo');
    }
    const caller = asCaller(request);
    const { profileId, memberId } = await requireMembership(caller, body.groupId);
    const { data: group, error: groupError } = await caller
      .from('groups')
      .select('type')
      .eq('id', body.groupId)
      .single();
    if (groupError) throw new HttpError(400, 'VALIDATION_FAILED', 'Could not read group');
    if (group?.type === 'company') {
      throw new HttpError(400, 'COMPANY_GROUP', 'Use business entries');
    }
    // The service client below skips the database's view-only trigger, so ask for it here.
    await assertAgentMayWrite(caller, body.groupId);
    const service = asService();

    await enforceRateLimit(service, request, 'expense-write', profileId);

    // What this mutation id already wrote, if anything.
    const landed = async () => {
      const { data } = await service
        .from('expense_versions')
        .select('id, expense_id, version_no, author_member_id, amount, description')
        .eq('client_mutation_id', body.clientMutationId)
        .maybeSingle();
      if (!data) return null;
      // Another member's mutation id is not ours to replay (and its ids stay unleaked).
      if (data.author_member_id !== memberId) {
        throw new HttpError(409, 'MUTATION_ID_CONFLICT', 'That clientMutationId is already in use');
      }
      // Same key, different payload: an agent that changed its mind would otherwise believe the new amount was saved.
      if (replayDiffers(data, body)) {
        throw new HttpError(
          409,
          'IDEMPOTENCY_KEY_REUSED',
          'That retry key was already used for a different expense. Use a new key for a new expense, or the same details to retry.',
        );
      }
      return data;
    };

    // Replay of a mutation we already applied: return what we wrote before.
    const existing = await landed();
    if (existing) {
      return json({
        expenseId: existing.expense_id,
        versionId: existing.id,
        versionNo: existing.version_no,
        replayed: true,
      });
    }

    const amount = parseMinor(body.amount, 'amount');
    if (amount <= 0n) throw new HttpError(400, 'INVALID_AMOUNT', 'Amount must be more than zero');

    // Before anything is written, and only for an agent: the app's own writes
    // do not reach a ceiling here. After the replay check above, so retrying a
    // mutation that already landed is still free — an agent retries on a
    // timeout, and refusing the retry would leave it believing the expense was
    // never written.
    // One transaction checks the caps and records the write, so parallel requests cannot all fit under the day's total.
    const reservationId = await reserveAgentWrite(caller, {
      action: 'expense.write', // becomes expense.add / expense.edit once the write lands
      groupId: body.groupId,
      objectId: body.expenseId ?? null,
      amountMinor: amount,
      currency: body.currency,
    });
    release = () => finishAgentWrite(service, profileId, reservationId, null);

    const payers = Object.entries(body.payers ?? {}).map(
      ([id, value]) => [id, parseMinor(value, 'payer amount')] as const,
    );
    const paid = payers.reduce((total, [, value]) => total + value, 0n);
    if (paid !== amount) {
      throw new HttpError(
        400,
        'PAYER_MISMATCH',
        `Payers add up to ${paid} but the expense is ${amount}`,
      );
    }

    // The authoritative computation.
    const expenseId = body.expenseId ?? crypto.randomUUID();
    // Minor units arrive as strings, because JSON has no bigint. Parsing here
    // rather than trusting the shape means a client that sends a fractional
    // share is refused rather than having it rounded into the ledger.
    let splitParams: SplitParams;
    try {
      splitParams = parseSplitParams(body.splitParams);
    } catch (bad) {
      throw new HttpError(400, 'INVALID_SPLIT_PARAMS', (bad as Error).message);
    }
    // Nobody who has left the group takes a share (same rule as /sync): equal and
    // weighted splits are re-split among who remains, a typed split is refused
    // only if the leaver would carry money. computeShares throws a SplitError
    // with its own vocabulary — EXACT_SUM_MISMATCH, PERCENT_SUM_MISMATCH,
    // UNCLAIMED_ITEM. Letting it escape turns a fixable mistake into a 500 that
    // says "Something went wrong", which is no use to somebody staring at a
    // spreadsheet.
    //
    // One RPC, one transaction. Writing the version, the payers and the shares
    // as separate PostgREST calls would let the Σpayers = Σshares = amount
    // trigger fire against a half-written expense — and a crash in between
    // would leave a version with no shares in the ledger.
    //
    // The argument object is built by the one shared builder `/sync` uses too
    // (`buildApplyExpenseArgs` in @waves/core), so a direct write and a queued
    // write reach `waves_apply_expense` with an identical set of fields.
    let outcome;
    try {
      outcome = await applyReconciled(
        service,
        {
          groupId: body.groupId,
          expenseId: body.expenseId,
          amount,
          currency: body.currency,
          params: splitParams,
          participants: body.participants,
          seed: expenseId,
        },
        async (resolved) => {
          // One definition of "the client agrees with us", shared with /sync and
          // property-tested in @waves/core rather than written out twice here.
          // (Not after a drop: the client's figures still include whoever left.)
          try {
            if (resolved.dropped.length === 0)
              verifyClientShares(resolved.shares, body.expectedShares);
          } catch (mismatch) {
            throw new HttpError(409, 'SHARE_MISMATCH', (mismatch as Error).message);
          }
          const args = buildApplyExpenseArgs({
            groupId: body.groupId,
            expenseId: body.expenseId ?? expenseId,
            authorMemberId: memberId,
            description: body.description,
            category: body.category ?? null,
            expenseDate: body.expenseDate,
            currency: body.currency,
            amount,
            splitParams: resolved.params,
            payers,
            shares: resolved.shares,
            clientMutationId: body.clientMutationId,
            notes: body.notes ?? null,
            receiptId: body.receiptId ?? null,
            baseVersionNo: body.baseVersionNo ?? null,
            fx: body.fx ?? null,
            paymentMethod: body.paymentMethod ?? null,
            receiptShareUrl: validReceiptShareUrl(body.receiptShareUrl),
            categoryMeta: body.categoryMeta,
            location: body.location,
            subEventId: body.subEventId ?? null,
            isDeposit: body.isDeposit ?? false,
            balanceDueMinor:
              body.balanceDueMinor == null
                ? null
                : parseMinor(body.balanceDueMinor, 'balanceDueMinor'),
            balanceDueDate: body.balanceDueDate ?? null,
            occurredAt: body.occurredAt ?? null,
            payee: typeof body.payee === 'string' ? body.payee : null,
            reimbursable: typeof body.reimbursable === 'boolean' ? body.reimbursable : null,
          });
          if (refuseStale) {
            const strict = await service.rpc(APPLY_AT_VERSION, args);
            // Deployed ahead of the migration: write as before, on the API's own earlier check.
            if (!notMigratedYet(strict.error)) return strict;
          }
          return service.rpc('waves_apply_expense', args);
        },
      );
    } catch (bad) {
      if (bad instanceof HttpError) throw bad;
      const code = (bad as { code?: string }).code ?? 'INVALID_SPLIT';
      throw new HttpError(400, code, (bad as Error).message);
    }
    const { data: applied, error: applyError, resolved } = outcome;
    const shares = resolved.shares;

    if (applyError) {
      // Surface the database's own vocabulary — UNKNOWN_MEMBER, WRONG_GROUP,
      // SHARE_MISMATCH — instead of a generic 500.
      const code = /^([A-Z_]+):/.exec(applyError.message)?.[1];
      const status = code === 'STALE_REVISION' ? 409 : code ? 400 : 500;
      throw new HttpError(status, code ?? 'INTERNAL', applyError.message);
    }

    const result = applied as {
      expenseId: string;
      versionId: string;
      versionNo: number;
      replayed: boolean;
    };

    // The ledger has it; note who really asked for it. A no-op for the app.
    // Agents send their own expenseId on a new expense too (idempotency), so only the version says it was an edit.
    // A replayed loser wrote nothing, so its reservation is released instead.
    if (result.replayed) {
      // Two requests with one key can both pass the first look; the loser may carry other details.
      await landed();
      await release();
    } else {
      await finishAgentWrite(
        service,
        profileId,
        reservationId,
        result.versionNo > 1 ? 'expense.edit' : 'expense.add',
        result.expenseId,
      );
      // Committed: a later failure must not release it (the database refuses anyway).
      release = async () => {};
    }

    // Two identical requests can both pass the replay lookup above; the loser's
    // reconciliation never reached the ledger, so it is told what the first wrote
    // (as the early replay is) and leaves no history row.
    if (result.replayed) {
      return json({
        expenseId: result.expenseId,
        versionId: result.versionId,
        versionNo: result.versionNo,
        replayed: true,
      });
    }

    await noteLeftOut(service, {
      groupId: body.groupId,
      actorMemberId: memberId,
      expenseId: result.expenseId,
      description: body.description,
      moved: resolved.moved,
    });

    return json({
      ...result,
      ...(resolved.moved.length > 0 ? { droppedMemberIds: resolved.moved.map((m) => m.id) } : {}),
      shares: Object.fromEntries([...shares].map(([id, value]) => [id, value.toString()])),
    });
  } catch (error) {
    await release();
    return errorResponse(error, { fn: 'expense-write' });
  }
});
