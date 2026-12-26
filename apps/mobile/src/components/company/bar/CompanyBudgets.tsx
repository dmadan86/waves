/** Budgets & sites: manager pools, budget requests and work sites. Owners only. */

import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';

import { Text, directionalIcon, iconSize, useTheme } from '@waves/ui';

import { OwnerCashList } from '@/components/company/CompanyCash';
import { CompanySites, useAddSiteSheet } from '@/components/company/CompanySites';
import { useMoney } from '@/components/company/dashboard/parts';
import { SectionShell } from '@/components/company/bar/SectionShell';
import { EmptyCard, ListRow, PlainHeader, StandardCard } from '@/components/standard';
import { useCompanyEntries, useCompanyProjects } from '@/data/companyEntries';
import { displayName } from '@/data/types';
import { useStrings } from '@/i18n';

export function CompanyBudgets({ groupId }: { groupId: string }) {
  const theme = useTheme();
  const { t } = useStrings();
  const view = useCompanyEntries(groupId);
  const fmt = useMoney(view.currency);
  const addSite = useAddSiteSheet(groupId);
  const sites = useCompanyProjects(groupId).filter((p) => !p.archived_at);
  const live = view.members.filter((m) => !m.left_at);
  const managers = live.filter((m) => m.role === 'manager');
  const requests = view.entries
    .filter((e) => e.kind === 'pool_request' && !e.deleted)
    .sort((a, b) => b.occurredOn.localeCompare(a.occurredOn));
  const noBudgets = managers.length === 0 && sites.length === 0 && requests.length === 0;
  return (
    <SectionShell
      groupId={groupId}
      view={view}
      ownerOnly
      header={<PlainHeader title={t.company.moreBudgets} />}
    >
      <>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.company.addSite}
          onPress={addSite.open}
        >
          <StandardCard
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              paddingHorizontal: 14,
              paddingVertical: 12,
            }}
          >
            <View
              style={{
                width: 44,
                height: 44,
                borderRadius: 22,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: theme.color.brandSoft,
              }}
            >
              <Ionicons name="location" size={iconSize.lg} color={theme.color.brand} />
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="body" style={{ fontWeight: '700' }}>
                {t.company.addSite}
              </Text>
              <Text variant="caption" tone="muted" numberOfLines={2}>
                {t.company.addSiteBody}
              </Text>
            </View>
            <Ionicons
              name={directionalIcon('chevron-forward')}
              size={iconSize.sm}
              color={theme.color.textFaint}
            />
          </StandardCard>
        </Pressable>
        {noBudgets ? (
          <EmptyCard
            icon="wallet-outline"
            title={t.company.budgetsNone}
            helper={t.company.budgetsNoneBody}
            action={{ label: t.company.addSite, onPress: addSite.open }}
          />
        ) : (
          <>
            <OwnerCashList groupId={groupId} view={view} />
            {requests.length > 0 ? (
              <>
                <Text variant="title">{t.company.budgetRequests}</Text>
                <StandardCard>
                  {requests.map((r, i) => {
                    const m = live.find((x) => x.id === r.memberId);
                    return (
                      <ListRow
                        key={r.id}
                        title={m ? displayName(m, null, null, t.misc.someone) : t.misc.someone}
                        subtitle={[m?.employee_id, r.note].filter(Boolean).join(' · ') || undefined}
                        amount={fmt(r.amount)}
                        divider={i < requests.length - 1}
                      />
                    );
                  })}
                </StandardCard>
              </>
            ) : null}
            <CompanySites groupId={groupId} view={view} />
          </>
        )}
        {addSite.sheet}
      </>
    </SectionShell>
  );
}
