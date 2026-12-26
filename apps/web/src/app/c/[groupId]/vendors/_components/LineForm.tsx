'use client';

/** Add a bill (or, for a vendor's own login, submit one for confirmation). */
import { useRef, useState } from 'react';
import {
  MutationKind,
  duplicateVendorBill,
  vendorDueBeforeBillDate,
  minorUnitExponent,
  minorUnitScale,
  type VendorLine,
  parseMajor,
  type CurrencyCode,
} from '@waves/core';

import { useStrings } from '@/i18n-context';
import { friendlyError } from '@/lib/errors';
import { useAction, useVendorsData } from '@/lib/company/useVendors';
import { useSync } from '@/lib/sync';
import {
  todayIso,
  validIsoDate,
  vendorEntryCreatePayload,
  vendorEntryUpdatePayload,
} from '@/lib/company/vendors';
import { fill } from '@/i18n';
import { Field, PhotoPicker, uploadLinePhotos, useVendorFormat } from './parts';

export function amountMinor(text: string, currency: string): bigint {
  try {
    return parseMajor(text, currency as CurrencyCode).minor;
  } catch {
    return 0n;
  }
}

/** An amount as the text a person would type: 2500.50, or 2500 for a currency without cents. */
function majorText(minor: bigint, currency: string): string {
  const exponent = minorUnitExponent(currency as CurrencyCode);
  if (exponent === 0) return minor.toString();
  const scale = minorUnitScale(currency as CurrencyCode);
  return `${minor / scale}.${(minor % scale).toString().padStart(exponent, '0')}`;
}

export function LineForm({
  groupId,
  vendorId,
  currency,
  submitted = false,
  line,
  onClose,
}: {
  groupId: string;
  vendorId: string;
  currency: string;
  submitted?: boolean;
  /** Set to fix a bill that is still pending, instead of adding a new one. */
  line?: VendorLine;
  onClose: () => void;
}) {
  const { t } = useStrings();
  const s = t.company.vendors;
  const { mutate, refresh } = useSync();
  const action = useAction();
  const d = useVendorsData(groupId);
  // The version and site the form was opened at: a refresh while typing must not slip past the server's check.
  const [base] = useState(line);
  const f = useVendorFormat(currency);
  const [amount, setAmount] = useState(line ? majorText(line.amount, currency) : '');
  const [date, setDate] = useState(line?.occurredOn ?? todayIso());
  const [dueOn, setDueOn] = useState(line?.dueOn ?? '');
  const [note, setNote] = useState(line?.note ?? '');
  const [invoiceNo, setInvoiceNo] = useState(line?.invoiceNo ?? '');
  const [files, setFiles] = useState<File[]>([]);
  // One id per form, so a double click or a retry is the same request to the server.
  const entryId = useRef(crypto.randomUUID()).current;
  const minor = amountMinor(amount, currency);
  const duplicate =
    minor > 0n && validIsoDate(date)
      ? duplicateVendorBill(d.vendors.lines, {
          vendorId,
          amount: minor,
          occurredOn: date,
          ignoreId: line?.id,
        })
      : undefined;
  const dueBeforeDate = vendorDueBeforeBillDate(date, dueOn);
  const valid =
    minor > 0n && validIsoDate(date) && (!dueOn || validIsoDate(dueOn)) && !dueBeforeDate;
  const [photoError, setPhotoError] = useState<string | null>(null);

  const submit = () =>
    void action.run(
      async () => {
        if (base) {
          await mutate(
            MutationKind.CompanyVendorEntryUpdate,
            groupId,
            vendorEntryUpdatePayload({
              line: base,
              projectId: base.projectId,
              amountMinor: minor,
              occurredOn: date,
              note,
              dueOn,
              invoiceNo,
            }),
          );
          onClose();
          return;
        }
        await mutate(
          MutationKind.CompanyVendorEntryCreate,
          groupId,
          vendorEntryCreatePayload({
            entryId,
            vendorId,
            kind: 'bill',
            amountMinor: minor,
            occurredOn: date,
            note,
            dueOn,
            invoiceNo,
          }),
        );
        if (files.length) {
          const failed = await uploadLinePhotos(groupId, entryId, files, refresh, s.uploadFailed);
          if (failed) {
            setPhotoError(failed);
            return;
          }
        }
        onClose();
      },
      (e) => friendlyError(e, 'web.vendors.bill.add', { fallback: s.failed }),
    );

  return (
    <div className="panel">
      <h2>{line ? s.editBill : s.addBill}</h2>
      {submitted ? <p className="sub">{s.billHint}</p> : null}
      <Field
        label={s.amount}
        value={amount}
        onChange={setAmount}
        inputMode="decimal"
        maxLength={16}
      />
      <Field label={`${s.date} (${s.dateHint})`} value={date} onChange={setDate} maxLength={10} />
      {!validIsoDate(date) ? (
        <p role="alert" className="error">
          {s.invalidDate}
        </p>
      ) : null}
      <Field
        label={`${s.dueDate} (${s.dateHint})`}
        value={dueOn}
        onChange={setDueOn}
        maxLength={10}
      />
      {dueBeforeDate ? (
        <p role="alert" className="error">
          {s.dueBeforeDate}
        </p>
      ) : null}
      <Field label={s.invoiceNo} value={invoiceNo} onChange={setInvoiceNo} maxLength={40} />
      <Field label={s.note} value={note} onChange={setNote} maxLength={500} />
      {duplicate ? (
        <p className="faint">
          {fill(s.duplicateHint, { amount: f.money(minor), date: f.date(date) })}
        </p>
      ) : null}
      {line ? null : <PhotoPicker files={files} setFiles={setFiles} />}
      {(action.error ?? photoError) ? (
        <p role="alert" className="error">
          {action.error ?? photoError}
        </p>
      ) : null}
      <div className="row-field">
        <button
          type="button"
          className="btn brand"
          disabled={!valid || action.busy}
          onClick={submit}
        >
          {line ? s.save : s.addBill}
        </button>
        <button type="button" className="btn soft" onClick={onClose}>
          {s.close}
        </button>
      </div>
    </div>
  );
}
