/** Company › one employee's claim PDF. An employee makes their own; an admin can make one for any employee. */

import { useMemo, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { materialiseCompanyEntryAttachments, type CurrencyCode } from '@waves/core';

import { ClaimComposer, type ClaimCandidate } from '@/components/claim/ClaimComposer';
import { useCompanyEntries } from '@/data/companyEntries';
import { useCompanyTags } from '@/data/companyTags';
import { useGroup } from '@/data/hooks';
import { displayName } from '@/data/types';
import { useStrings } from '@/i18n';
import { restrictedImageUrl } from '@/lib/storage';
import { useSync } from '@/sync';

export default function CompanyClaimScreen() {
  const { id, member: memberParam } = useLocalSearchParams<{ id: string; member?: string }>();
  const groupId = id ?? '';
  const { t } = useStrings();
  const view = useCompanyEntries(groupId);
  const { group } = useGroup(groupId);
  const tags = useCompanyTags(groupId, view);
  const { mirror } = useSync();
  // Places typed for this claim only: a company entry has no place of its own.
  const [places, setPlaces] = useState<Readonly<Record<string, string>>>({});

  // The server only sends an employee their own entries; an admin may name anyone they manage.
  const member = view.members.find((m) => m.id === (memberParam ?? view.me?.id)) ?? view.me ?? null;

  const candidates = useMemo<ClaimCandidate[]>(
    () =>
      view.entries
        .filter(
          (e) =>
            member !== null &&
            e.memberId === member.id &&
            e.kind === 'expense' &&
            !e.deleted &&
            e.status !== 'rejected' &&
            e.status !== 'reimbursed',
        )
        .map((e) => ({
          id: e.id,
          date: e.occurredOn,
          capturedAt: e.createdAt,
          description: e.note?.trim() || e.vendor?.trim() || '',
          category: e.category ? tags.label(e.category) : t.company.catOther,
          place: [e.fromText, e.toText].filter(Boolean).join(' → ') || places[e.id] || null,
          amount: e.amount,
          currency: e.currency as CurrencyCode,
          photoRefs: view.receiptEntryIds.has(e.id) ? [e.id] : [],
        })),
    [view.entries, view.receiptEntryIds, member, tags, t, places],
  );

  return (
    <ClaimComposer
      prefsKey={`company:${groupId}`}
      claimant={member ? displayName(member, null, null, t.misc.someone) : ''}
      candidates={candidates}
      companyTemplate={group.data?.company_claim_template ?? null}
      companyLogoPath={group.data?.photo_path ?? null}
      photoUris={async (refs) => {
        const out: string[] = [];
        for (const entryId of refs) {
          for (const photo of materialiseCompanyEntryAttachments(mirror, { entryId })) {
            const url = await restrictedImageUrl(
              'company-entry-images',
              entryId,
              photo.storage_path,
            );
            if (url) out.push(url);
          }
        }
        return out;
      }}
      onAddPlace={(entryId, place) => setPlaces((cur) => ({ ...cur, [entryId]: place }))}
    />
  );
}
