'use client';

/** The "what do you use Waves for" choices, and the one-time card on the Overview that asks. */

import { useState } from 'react';
import { Briefcase, Check, House, Plane, Users, Wallet, type LucideIcon } from 'lucide-react';

import { PURPOSES, togglePurpose, type Purpose } from '@waves/core';

import { useStrings } from '@/i18n-context';
import { purposeStrings } from '@/i18n-purposes';
import { useAuth } from '@/lib/auth';
import { savePurposes, usePurposes } from '@/lib/purposes';

const ICON: Record<Purpose, LucideIcon> = {
  trip: Plane,
  flat: House,
  family: Users,
  work: Briefcase,
  own: Wallet,
};

export function PurposeList({
  picked,
  onToggle,
  disabled = false,
}: {
  picked: readonly Purpose[];
  onToggle: (key: Purpose) => void;
  disabled?: boolean;
}) {
  const { language } = useStrings();
  const s = purposeStrings(language);
  return (
    <div className="list" role="group" aria-label={s.ask}>
      {PURPOSES.map((key) => {
        const Icon = ICON[key];
        const on = picked.includes(key);
        return (
          <button
            key={key}
            type="button"
            role="checkbox"
            aria-checked={on}
            className="item"
            disabled={disabled}
            onClick={() => onToggle(key)}
          >
            <Icon size={18} strokeWidth={1.75} aria-hidden />
            <span className="grow">
              <span className="title">{s.names[key]}</span>
              <span className="meta">{s.subs[key]}</span>
            </span>
            {on ? <Check size={16} strokeWidth={2} aria-hidden /> : null}
          </button>
        );
      })}
    </div>
  );
}

/** Only accounts this new are asked: somebody who has used Waves for months is not new to it. */
const NEW_ACCOUNT_MS = 7 * 24 * 60 * 60 * 1000;

export function PurposePrompt({ profileId }: { profileId: string }) {
  const { language } = useStrings();
  const s = purposeStrings(language);
  const { session, isGuest } = useAuth();
  const { answered } = usePurposes(profileId);
  const [picked, setPicked] = useState<Purpose[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [openedAt] = useState(() => Date.now());

  const created = Date.parse(session?.user.created_at ?? '');
  if (answered || isGuest || !(openedAt - created < NEW_ACCOUNT_MS)) return null;

  const save = async (picks: readonly Purpose[]) => {
    setBusy(true);
    setFailed(false);
    try {
      await savePurposes(profileId, () => picks);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel" aria-labelledby="purpose-title">
      <div className="panel-head">
        <h2 id="purpose-title">{s.ask}</h2>
        <button type="button" className="btn soft" disabled={busy} onClick={() => void save([])}>
          {s.skip}
        </button>
      </div>
      <p className="faint" style={{ marginBottom: 8 }}>
        {s.hint}
      </p>
      <PurposeList
        picked={picked}
        disabled={busy}
        onToggle={(key) => setPicked((now) => togglePurpose(now, key))}
      />
      {failed ? <p role="alert">{s.couldNotSave}</p> : null}
      <button
        type="button"
        className="btn"
        style={{ marginTop: 12 }}
        disabled={busy || picked.length === 0}
        onClick={() => void save(picked)}
      >
        {s.done}
      </button>
    </section>
  );
}
