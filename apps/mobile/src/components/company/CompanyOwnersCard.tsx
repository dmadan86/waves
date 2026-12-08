/**
 * Who runs the company, for the people who cannot see the owners' rows (employees and managers: the
 * member table's privacy policy shows them only themselves or their team). Read from the server's
 * names-only directory, which lists every owner to everyone in the company.
 */

import { Badge, useTheme } from '@waves/ui';

import { PersonAvatar } from '@/components/PersonAvatar';
import { LIST_TILE, ListCard, ListItem, SectionHeader } from '@/components/standard';
import { useCompanyPeople } from '@/data/companyEntries';
import { useStrings } from '@/i18n';

interface DirectoryPerson {
  readonly member_id: string;
  readonly display_name: string;
  readonly role: string;
}

/** The owners to list, by name, without the viewer themself. */
export function ownersForStaff<P extends DirectoryPerson>(
  people: readonly P[],
  myMemberId: string | null | undefined,
): P[] {
  return people
    .filter((p) => p.role === 'admin' && p.member_id !== myMemberId)
    .sort((a, b) => a.display_name.localeCompare(b.display_name));
}

export function CompanyOwnersCard({
  groupId,
  myMemberId,
}: {
  groupId: string;
  myMemberId: string | null | undefined;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const people = useCompanyPeople(groupId, 'company').data ?? [];
  const owners = ownersForStaff(people, myMemberId);
  if (owners.length === 0) return null;
  return (
    <>
      <SectionHeader title={t.company.ownersTitle} />
      <ListCard style={{ marginTop: -theme.spacing.xs }}>
        {owners.map((o, index) => (
          <ListItem
            key={o.member_id}
            leading={<PersonAvatar name={o.display_name} size={LIST_TILE} />}
            title={o.display_name}
            subtitle={t.company.ownersHint}
            trailing={<Badge label={t.company.pillOwner} tone="brand" />}
            accessibilityLabel={`${o.display_name}, ${t.company.pillOwner}`}
            divider={index > 0}
          />
        ))}
      </ListCard>
    </>
  );
}
