'use client';

/**
 * What the vendor's own login may still do with one line: fix a pending bill, answer a rejected one,
 * nudge about an unpaid confirmed one, and say whether a recorded payment arrived. The server holds
 * the same rules; this only hides what would be a no-op.
 */
import { useState } from 'react';

import { MutationKind, vendorRemindState, type VendorLine } from '@waves/core';

import { useStrings } from '@/i18n-context';
import { friendlyError } from '@/lib/errors';
import { useAction, useVendorsData } from '@/lib/company/useVendors';
import {
  vendorEntryNotePayload,
  vendorEntryReceivedPayload,
  vendorEntryRemindPayload,
} from '@/lib/company/vendors';
import { LineForm } from './LineForm';
import { Field } from './parts';

export function LineActions({ groupId, line }: { groupId: string; line: VendorLine }) {
  const { t } = useStrings();
  const s = t.company.vendors;
  const d = useVendorsData(groupId);
  const action = useAction();
  const [sheet, setSheet] = useState<'edit' | 'dispute' | 'reply' | null>(null);
  const [note, setNote] = useState('');
  const fail = (e: unknown) => friendlyError(e, 'web.vendors.entry', { fallback: s.failed });
  const mine = line.createdBy === d.vendors.myMemberId;
  const run = (kind: MutationKind, payload: Record<string, unknown>) =>
    void action.run(() => d.mutate(kind, groupId, payload), fail);

  if (sheet === 'edit')
    return (
      <LineForm
        groupId={groupId}
        vendorId={line.vendorId}
        currency={d.vendors.currency}
        line={line}
        onClose={() => setSheet(null)}
      />
    );
  if (sheet)
    return (
      <div className="panel">
        <h2>{sheet === 'dispute' ? s.notReceivedWhy : s.replyWhy}</h2>
        <p className="sub">{sheet === 'dispute' ? s.notReceivedHint : s.replyHint}</p>
        <Field label={s.note} value={note} onChange={setNote} maxLength={500} />
        {action.error ? (
          <p role="alert" className="error">
            {action.error}
          </p>
        ) : null}
        <div className="row-field">
          <button
            type="button"
            className="btn brand"
            disabled={!note.trim() || action.busy}
            onClick={() =>
              void action
                .run(
                  () =>
                    d.mutate(
                      sheet === 'dispute'
                        ? MutationKind.CompanyVendorEntryDispute
                        : MutationKind.CompanyVendorEntryReply,
                      groupId,
                      vendorEntryNotePayload({ entryId: line.id, note }),
                    ),
                  fail,
                )
                .then((ok) => {
                  if (ok) {
                    setSheet(null);
                    setNote('');
                  }
                })
            }
          >
            {s.send}
          </button>
          <button type="button" className="btn soft" onClick={() => setSheet(null)}>
            {s.close}
          </button>
        </div>
      </div>
    );

  const remindState = vendorRemindState(line, d.vendors.lines);
  const open = remindState === 'open';
  const button = (label: string, onClick: () => void, disabled = false) => (
    <button type="button" className="btn soft" disabled={disabled || action.busy} onClick={onClick}>
      {label}
    </button>
  );
  return (
    <>
      {line.kind === 'bill' && mine && line.status === 'pending'
        ? button(s.editBill, () => setSheet('edit'))
        : null}{' '}
      {line.kind === 'bill' && mine && line.status === 'rejected' && !line.replyNote
        ? button(s.reply, () => setSheet('reply'))
        : null}{' '}
      {remindState === 'open' || remindState === 'reminded'
        ? button(
            open ? s.remind : s.reminded,
            () => run(MutationKind.CompanyVendorEntryRemind, vendorEntryRemindPayload(line.id)),
            !open,
          )
        : null}{' '}
      {line.kind !== 'bill' && line.status === 'approved' && !line.receivedAt ? (
        <>
          {button(s.markReceived, () =>
            run(
              MutationKind.CompanyVendorEntryReceived,
              vendorEntryReceivedPayload({ entryId: line.id, received: true }),
            ),
          )}{' '}
          {line.disputedAt ? null : button(s.notReceived, () => setSheet('dispute'))}
        </>
      ) : null}
      {remindState === 'limit' || remindState === 'disputed' ? (
        <p className="muted" role="status">
          {remindState === 'limit' ? s.remindLimit : s.remindDisputed}
        </p>
      ) : null}
      {action.error ? (
        <p role="alert" className="error">
          {action.error}
        </p>
      ) : null}
    </>
  );
}
