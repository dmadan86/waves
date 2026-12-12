/** Personal › Work claims: pick work expenses (or a date range) and make one claim PDF with the bills. */

import { useMemo } from 'react';

import { ClaimComposer, type ClaimCandidate } from '@/components/claim/ClaimComposer';
import { PersonalGuard } from '@/components/PersonalGuard';
import { usePersonalLedger, useUpsertPersonalRecord } from '@/data/personal';
import { useStrings } from '@/i18n';
import { useViewerId } from '@/lib/auth';
import { personalTxnCategoryLabel } from '@/lib/personalTxnCategoryLabel';
import { resolvePersonalReceipt } from '@/lib/personalReceipt';
import { useProfileForDisplay } from '@/lib/profileCache';
import { encodeTxn } from '@waves/core';

function PersonalClaimsBody() {
  const { t } = useStrings();
  const { txns } = usePersonalLedger();
  const ownerId = useViewerId();
  const profile = useProfileForDisplay();
  const upsert = useUpsertPersonalRecord();

  const candidates = useMemo<ClaimCandidate[]>(
    () =>
      txns
        .filter((x) => x.kind === 'expense' && !x.loanId)
        .map((x) => ({
          id: x.id,
          date: x.date,
          capturedAt: x.capturedAt ?? null,
          description: x.note?.trim() ?? '',
          category:
            personalTxnCategoryLabel(
              x.category,
              (key) => t.categories[key as keyof typeof t.categories] ?? null,
            ) ?? t.categories.other,
          place: x.place?.trim() || null,
          amount: x.amount,
          currency: x.currency,
          photoRefs: x.receiptKey ? [x.receiptKey] : [],
          work: x.reimbursable === true,
        })),
    [txns, t],
  );

  return (
    <ClaimComposer
      key={ownerId ?? ''}
      prefsKey={`personal:${ownerId ?? ''}`}
      claimant={profile?.display_name?.trim() || ''}
      candidates={candidates}
      workFilter
      photoUris={async (refs) => {
        const out: string[] = [];
        for (const ref of refs) {
          const shown = await resolvePersonalReceipt(ownerId, ref);
          if (shown.kind === 'image') out.push(shown.uri);
        }
        return out;
      }}
      onAddPlace={(id, place) => {
        const txn = txns.find((x) => x.id === id);
        if (txn) {
          upsert.mutate({
            recordId: txn.id,
            recordKind: 'txn',
            data: encodeTxn({ ...txn, place }),
          });
        }
      }}
    />
  );
}

export default function PersonalClaimsScreen() {
  return (
    <PersonalGuard>
      <PersonalClaimsBody />
    </PersonalGuard>
  );
}
