'use client';

import { Suspense, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';

import {
  minorInputOrZero,
  CLIENT_SOURCES,
  formatMinorInput,
  type ClientPriority,
  type ClientSource,
  type CurrencyCode,
} from '@waves/core';

import { useStrings } from '@/i18n-context';
import {
  addFollowUpPayload,
  clientKinds,
  clientSetPayload,
  inquirySetPayload,
} from '@/lib/company/clients';
import { CompanyPage, useSourceLabel } from '@/lib/company/ClientParts';
import { useCompanyClients, useCompanyWrite } from '@/lib/company/useClients';
import { addDays } from '@waves/core';
import { fill } from '@/i18n';
import { todayIso } from '@/lib/company/view';
import { b56, CLIENT_CATEGORIES, categoryLabel } from '@/lib/company/b56Strings';
import { matchClients } from '@/lib/company/clientMatch';
import { clientNotePayload } from '@/lib/company/clients';
import { useLocalized } from '@/lib/company/localized';

type Follow = 'today' | 'tomorrow' | 'three' | 'pick' | 'none';

export default function NewClientPage() {
  return (
    <Suspense fallback={null}>
      <Form />
    </Suspense>
  );
}

function Form() {
  const { groupId } = useParams<{ groupId: string }>();
  const edit = useSearchParams().get('edit');
  const router = useRouter();
  const { t } = useStrings();
  const s = t.company.clients;
  const x = useLocalized(b56);
  const view = useCompanyClients(groupId);
  const sourceLabel = useSourceLabel();
  const { run, busy, error } = useCompanyWrite(groupId);
  const existing = edit ? view.clients.find((c) => c.id === edit) : undefined;
  const today = todayIso();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [need, setNeed] = useState('');
  const [source, setSource] = useState<ClientSource>('walk_in');
  const [owner, setOwner] = useState<string | null | undefined>(undefined);
  const [follow, setFollow] = useState<Follow>('today');
  const [pickedDay, setPickedDay] = useState(today);
  const [value, setValue] = useState('');
  const [address, setAddress] = useState('');
  const [email, setEmail] = useState('');
  const [company, setCompany] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [priority, setPriority] = useState<ClientPriority>('normal');
  const [notes, setNotes] = useState('');
  const [attached, setAttached] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<string | null>(null);
  // Fill the form once from the client being edited.
  if (existing && loaded !== existing.id) {
    setLoaded(existing.id);
    setName(existing.name);
    setPhone(existing.phone ?? '');
    setNeed(existing.need ?? '');
    setSource(existing.source);
    setOwner(existing.ownerMemberId);
    setFollow('none');
    setValue(
      existing.expectedValueMinor
        ? formatMinorInput(existing.expectedValueMinor, view.company.currency as CurrencyCode)
        : '',
    );
    setAddress(existing.address ?? '');
    setEmail(existing.email ?? '');
    setCompany(existing.companyName ?? '');
    setCategory(existing.category);
    setPriority(existing.priority);
  }
  // A customer already on the books: offer it instead of a duplicate.
  const matches = existing ? [] : matchClients(view.clients, { name, phone });
  const shown = attached ? matches.filter((m) => m.id === attached) : matches;
  // Fixed per form so a retry after a failed step resumes it instead of making a second record.
  const [ids] = useState(() => ({
    client: crypto.randomUUID(),
    inquiry: crypto.randomUUID(),
    task: crypto.randomUUID(),
  }));
  // Only checked when the new client's own details are being saved: a picked existing client has no email field.
  const emailBad = !attached && email.trim() !== '' && !/^\S+@\S+\.\S+$/.test(email.trim());
  const ownerId = owner === undefined ? view.myMemberId : owner;
  const co = view.company;
  // A manager can hand work only to their own team or themself; the server refuses the rest.
  const assignable = view.owners.filter(
    (m) => co.isOwner || m.id === view.myMemberId || co.manageableIds.has(m.id),
  );
  const day = {
    today,
    tomorrow: addDays(today, 1),
    three: addDays(today, 3),
    pick: pickedDay,
    none: null,
  }[follow];

  const submit = async () => {
    if (busy || !name.trim() || emailBad) return;
    const minor = minorInputOrZero(value, co.currency);
    const valueMinor = minor > 0n ? minor.toString() : null;
    const saved = attached
      ? { clientId: attached, payload: null }
      : clientSetPayload(
          {
            clientId: existing?.id,
            name,
            phone,
            need,
            source,
            address,
            email,
            company,
            category,
            priority,
            expectedValueMinor: valueMinor,
            ownerMemberId: ownerId,
            stage: existing?.stage ?? 'inquiry',
            lostReason: existing?.lostReason ?? null,
          },
          ids.client,
        );
    if (saved.payload && !(await run(clientKinds.set, saved.payload))) return;
    if (!existing) {
      // A new client starts with its first inquiry, carrying what they need and the expected value.
      const inq = inquirySetPayload(
        {
          clientId: saved.clientId,
          title: need.trim() || name.trim(),
          details: need.trim().length > 120 ? need.trim() : null,
          expectedValueMinor: valueMinor,
          inquiryDate: today,
        },
        ids.inquiry,
      );
      if (!(await run(clientKinds.inquirySet, inq.payload))) return;
      if (notes.trim()) {
        const n = clientNotePayload({ clientId: saved.clientId, body: notes });
        if (!(await run(clientKinds.note, n))) return;
      }
      if (day && ownerId) {
        const task = addFollowUpPayload(
          {
            clientId: saved.clientId,
            memberId: ownerId,
            day,
            title: fill(s.followTitle, { name: name.trim() }),
          },
          ids.task,
        );
        if (!(await run(clientKinds.work, task as unknown as Record<string, unknown>))) return;
      }
    }
    router.replace(`/c/${groupId}/clients/${saved.clientId}`);
  };

  const blocked = co.suspended || !view.canAdd;
  return (
    <CompanyPage
      groupId={groupId}
      title={existing ? s.editClient : s.newInquiry}
      back={{ href: `/c/${groupId}/clients`, label: t.company.common.back }}
    >
      {blocked ? (
        <p>{co.suspended ? s.suspended : s.noAccess}</p>
      ) : (
        <div className="card">
          <label className="field">
            <span className="field-label">{s.namePh}</span>
            <input
              value={name}
              maxLength={120}
              onChange={(e) => {
                setName(e.target.value);
                setAttached(null);
              }}
            />
          </label>
          <label className="field">
            <span className="field-label">{s.phonePh}</span>
            <input
              type="tel"
              value={phone}
              maxLength={32}
              onChange={(e) => {
                setPhone(e.target.value);
                setAttached(null);
              }}
            />
          </label>
          {shown.length > 0 ? (
            <div className="card" role="group" aria-label={x.existing}>
              <strong>{x.existing}</strong>
              <p className="faint">{x.existingHint}</p>
              {shown.map((m) => (
                <p key={m.id}>
                  {m.name}
                  {m.phone ? ` · ${m.phone}` : ''}{' '}
                  {attached === m.id ? (
                    <button type="button" className="btn soft" onClick={() => setAttached(null)}>
                      {x.detach}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn soft"
                      onClick={() => {
                        setAttached(m.id);
                        setName(m.name);
                        setPhone(m.phone ?? '');
                      }}
                    >
                      {x.useThis}
                    </button>
                  )}
                </p>
              ))}
            </div>
          ) : null}
          <label className="field">
            <span className="field-label">{s.needPh}</span>
            <input value={need} maxLength={500} onChange={(e) => setNeed(e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">{s.cameFrom}</span>
            <select value={source} onChange={(e) => setSource(e.target.value as ClientSource)}>
              {CLIENT_SOURCES.map((src) => (
                <option key={src} value={src}>
                  {sourceLabel(src)}
                </option>
              ))}
            </select>
          </label>
          {!existing ? (
            <label className="field">
              <span className="field-label">{s.followUp}</span>
              <select value={follow} onChange={(e) => setFollow(e.target.value as Follow)}>
                <option value="today">{s.fuToday}</option>
                <option value="tomorrow">{s.fuTomorrow}</option>
                <option value="three">{s.fuThreeDays}</option>
                <option value="pick">{s.fuPick}</option>
                <option value="none">{s.fuNone}</option>
              </select>
              {follow === 'pick' ? (
                <input
                  type="date"
                  min={today}
                  value={pickedDay}
                  onChange={(e) => setPickedDay(e.target.value)}
                />
              ) : null}
            </label>
          ) : null}
          {view.canManage && assignable.length > 1 ? (
            <label className="field">
              <span className="field-label">{s.whoFollows}</span>
              <select value={ownerId ?? ''} onChange={(e) => setOwner(e.target.value || null)}>
                {assignable.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label className="field">
            <span className="field-label">{s.expectedValue}</span>
            <input inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} />
          </label>
          {attached ? null : (
            <>
              <label className="field">
                <span className="field-label">{x.email}</span>
                <input
                  type="email"
                  value={email}
                  maxLength={120}
                  aria-invalid={emailBad}
                  onChange={(e) => setEmail(e.target.value)}
                />
                {emailBad ? <span role="alert">{x.invalidEmail}</span> : null}
              </label>
              <label className="field">
                <span className="field-label">{x.companyName}</span>
                <input
                  value={company}
                  maxLength={120}
                  onChange={(e) => setCompany(e.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">{x.category}</span>
                <select
                  value={category ?? ''}
                  onChange={(e) => setCategory(e.target.value || null)}
                >
                  <option value="">{x.catNone}</option>
                  {CLIENT_CATEGORIES.map((k) => (
                    <option key={k} value={k}>
                      {categoryLabel(x, k)}
                    </option>
                  ))}
                  {category && !(CLIENT_CATEGORIES as readonly string[]).includes(category) ? (
                    <option value={category}>{category}</option>
                  ) : null}
                </select>
              </label>
              <label className="field">
                <span className="field-label">{x.priority}</span>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as ClientPriority)}
                >
                  <option value="normal">{x.prNormal}</option>
                  <option value="high">{x.prHigh}</option>
                  <option value="urgent">{x.prUrgent}</option>
                </select>
              </label>
            </>
          )}
          {!existing ? (
            <label className="field">
              <span className="field-label">{x.firstNote}</span>
              <textarea value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} />
            </label>
          ) : null}
          <label className="field">
            <span className="field-label">{s.addressPh}</span>
            <input value={address} onChange={(e) => setAddress(e.target.value)} />
          </label>
          {error ? <p role="alert">{error || s.saveFailed}</p> : null}
          <button
            className="btn brand"
            disabled={busy || !name.trim() || emailBad}
            onClick={() => void submit()}
          >
            {existing ? s.save : s.saveInquiry}
          </button>
        </div>
      )}
    </CompanyPage>
  );
}
