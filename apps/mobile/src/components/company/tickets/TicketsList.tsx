import { useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';

import { filterTickets, ticketCounts, type TicketTab } from '@waves/core';
import { Button, Screen, Text, useTheme } from '@waves/ui';

import { TicketRow } from '@/components/company/tickets/parts';
import {
  EmptyCard,
  PlainHeader,
  ScenicBody,
  SegmentedPills,
  StandardCard,
} from '@/components/standard';
import { useCompanySuspended } from '@/data/companyEntries';
import { useCompanyTickets, useNow } from '@/data/companyTickets';
import { fill, useStrings } from '@/i18n';
import { useBottomClearance } from '@/lib/clearance';
import { router } from '@/lib/navigation';
import { StatusScrollView } from '@/components/standard/StatusScrollView';

/** Complaints in three tabs: Open, Escalated (past due) and Resolved. `clientId` narrows it to one client. */
export function TicketsList({ groupId, clientId }: { groupId: string; clientId?: string }) {
  const theme = useTheme();
  const { t } = useStrings();
  const s = t.companyTickets;
  const clearance = useBottomClearance();
  const view = useCompanyTickets(groupId);
  const suspended = useCompanySuspended(groupId);
  const now = useNow();
  const [tab, setTab] = useState<TicketTab>('open');
  const scoped = clientId ? view.tickets.filter((x) => x.clientId === clientId) : view.tickets;
  const counts = ticketCounts(scoped, now);
  const rows = filterTickets(scoped, tab, now);
  const canAdd = view.canAdd && !suspended;
  const add = () =>
    router.push(
      `/group/${groupId}/company-ticket-add${clientId ? `?clientId=${clientId}` : ''}` as const,
    );
  return (
    <Screen edges={[]}>
      <StatusScrollView contentContainerStyle={{ paddingBottom: clearance + theme.spacing.xl }}>
        <PlainHeader
          title={s.title}
          trailing={
            canAdd && scoped.length > 0 ? (
              <Button
                label={s.newComplaint}
                variant="brand"
                size="sm"
                icon={<Ionicons name="add" size={18} color={theme.color.onBrand} />}
                onPress={add}
              />
            ) : undefined
          }
        />
        <ScenicBody>
          <SegmentedPills
            options={[
              { value: 'open', label: fill(s.tOpen, { n: counts.open }) },
              { value: 'escalated', label: fill(s.tEscalated, { n: counts.escalated }) },
              { value: 'resolved', label: fill(s.tResolved, { n: counts.resolved }) },
            ]}
            value={tab}
            onChange={setTab}
            filled
          />
          {scoped.length === 0 ? (
            <EmptyCard
              icon="clipboard-outline"
              title={s.emptyTitle}
              helper={s.emptyBody}
              action={canAdd ? { label: s.newComplaint, onPress: add } : undefined}
            />
          ) : rows.length === 0 ? (
            <StandardCard>
              <Text tone="muted" style={{ paddingVertical: theme.spacing.md, textAlign: 'center' }}>
                {s.emptyTab}
              </Text>
            </StandardCard>
          ) : (
            <StandardCard style={{ paddingVertical: 0 }}>
              {rows.map((tk, i) => (
                <TicketRow
                  key={tk.id}
                  ticket={tk}
                  now={now}
                  view={view}
                  divider={i < rows.length - 1}
                  onPress={() => router.push(`/group/${groupId}/company-ticket?ticketId=${tk.id}`)}
                />
              ))}
            </StandardCard>
          )}
        </ScenicBody>
      </StatusScrollView>
    </Screen>
  );
}
