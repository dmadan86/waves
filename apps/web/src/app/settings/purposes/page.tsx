'use client';

/** The first-run answer, changeable. Each tap saves; business tools in the menu follow it. */

import { useState } from 'react';
import Link from 'next/link';

import { togglePurpose, type Purpose } from '@waves/core';

import { AppFrame } from '@/components/AppFrame';
import { PurposeList } from '@/components/PurposePicker';
import { Section } from '@/components/Shell';
import { useStrings } from '@/i18n-context';
import { purposeStrings } from '@/i18n-purposes';
import { savePurposes, usePurposes } from '@/lib/purposes';

export default function PurposesPage() {
  return (
    <AppFrame current={Section.Settings}>
      {({ profileId }) => <Purposes profileId={profileId} />}
    </AppFrame>
  );
}

function Purposes({ profileId }: { profileId: string }) {
  const { t, language } = useStrings();
  const s = purposeStrings(language);
  const { picks } = usePurposes(profileId);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const toggle = async (key: Purpose) => {
    setBusy(true);
    setFailed(false);
    try {
      await savePurposes(profileId, (now) => togglePurpose(now, key));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>{s.row}</h1>
        </div>
      </div>
      <section className="panel">
        <p className="faint" style={{ marginBottom: 8 }}>
          {s.hint}
        </p>
        <PurposeList picked={picks} disabled={busy} onToggle={(key) => void toggle(key)} />
        {failed ? <p role="alert">{s.couldNotSave}</p> : null}
      </section>
      <p className="faint">{s.footnote}</p>
      <p className="faint">
        <Link className="plain-link" href="/settings">
          {t.settings.title}
        </Link>
      </p>
    </div>
  );
}
