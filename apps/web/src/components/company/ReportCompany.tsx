'use client';

/** "Report this company": any member or vendor may; one online RPC, never queued. Same call as the phone. */
import { useState } from 'react';

import { b513 } from '@/lib/company/b513Strings';
import { useLocalized } from '@/lib/company/localized';
import { supabase } from '@/lib/waves';

type Category = 'fraud' | 'illegal' | 'harassment' | 'wages' | 'other';
const CATEGORIES: readonly Category[] = ['fraud', 'illegal', 'harassment', 'wages', 'other'];

export async function reportCompany(
  groupId: string,
  category: Category,
  text: string,
): Promise<'sent' | 'limited'> {
  const { data, error } = await supabase.rpc('waves_company_report', {
    p_group_id: groupId,
    p_category: category,
    p_text: text,
  });
  if (error) throw new Error(error.message);
  return (data as { ok?: boolean } | null)?.ok ? 'sent' : 'limited';
}

export function ReportCompany({ groupId }: { groupId: string }) {
  const w = useLocalized(b513);
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<Category>('fraud');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const names: Record<Category, string> = {
    fraud: w.reportFraud,
    illegal: w.reportIllegal,
    harassment: w.reportHarassment,
    wages: w.reportWages,
    other: w.reportOther,
  };

  const send = async () => {
    setBusy(true);
    try {
      const sent = await reportCompany(groupId, category, text.trim());
      setResult({ ok: sent === 'sent', text: sent === 'sent' ? w.reportSent : w.reportLimit });
      if (sent === 'sent') {
        setOpen(false);
        setText('');
      }
    } catch {
      setResult({ ok: false, text: w.reportFailed });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label={w.reportCompany}>
      {result ? (
        <p role="status" className={result.ok ? 'faint' : 'error'}>
          {result.text}
        </p>
      ) : null}
      {open ? (
        <form
          className="panel"
          onSubmit={(event) => {
            event.preventDefault();
            if (text.trim()) void send();
          }}
        >
          <h2>{w.reportCompany}</h2>
          <p className="faint">{w.reportBody}</p>
          <div
            role="radiogroup"
            aria-label={w.reportCompany}
            style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}
          >
            {CATEGORIES.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={category === c}
                className={category === c ? 'btn brand' : 'btn soft'}
                onClick={() => setCategory(c)}
              >
                {names[c]}
              </button>
            ))}
          </div>
          <textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={w.reportPlaceholder}
            aria-label={w.reportPlaceholder}
            maxLength={1000}
          />
          <p>
            <button type="submit" className="btn brand" disabled={busy || !text.trim()}>
              {w.reportSend}
            </button>{' '}
            <button type="button" className="btn soft" onClick={() => setOpen(false)}>
              {w.cancel}
            </button>
          </p>
        </form>
      ) : (
        <button
          type="button"
          className="btn soft"
          onClick={() => {
            setResult(null);
            setOpen(true);
          }}
        >
          {w.reportCompany}
        </button>
      )}
    </section>
  );
}
