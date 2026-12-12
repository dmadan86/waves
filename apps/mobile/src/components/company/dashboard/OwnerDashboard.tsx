/**
 * The owner's company Overview (first tab of the company bar), as drawn in the owner's mockup:
 * attendance, money, tasks and urgent, what is due and recent activity, in the order the owner chose
 * (⋮ › Edit layout, or hold the cards). People, Pending, Payments and More are their own screens.
 * Waves records money; it never moves it.
 */

import { useState } from 'react';
import { View } from 'react-native';

import { RecentCompanyActivity } from '@/components/company/CompanyActivityFeed';
import { SectionShell } from '@/components/company/bar/SectionShell';
import { LayoutEditor, OverviewCards } from '@/components/company/dashboard/OverviewGrid';
import { OwnerHero } from '@/components/company/dashboard/CompanyHero';
import { ComingUpRow, NeedsAttention } from '@/components/company/dashboard/OverviewHome';
import { MoneyCards } from '@/components/company/dashboard/OverviewMoney';
import { CompanyChips, TaskBoard } from '@/components/company/dashboard/OverviewTaskBoard';
import { WorkingCapitalCard } from '@/components/company/dashboard/WorkingCapital';
import { OverviewTop } from '@/components/company/dashboard/OverviewTop';
import { OverviewUpcoming } from '@/components/company/dashboard/OverviewUpcoming';
import { UpcomingTimeOff } from '@/components/company/UpcomingTimeOff';
import { StalledSyncBanner } from '@/components/SyncBanner';
import { VoiceAddedStrip } from '@/components/VoiceAddedStrip';
import { useCompanyEntries } from '@/data/companyEntries';
import { useStrings } from '@/i18n';
import { useOverviewLayout } from '@/lib/overviewLayoutStore';
import { SECTION_GAP } from '@/components/standard/sectionGap';

export function OwnerDashboard({ groupId }: { groupId: string }) {
  const view = useCompanyEntries(groupId);
  const { t } = useStrings();
  const { layout, save, reset } = useOverviewLayout(groupId, 'owner');
  const [editing, setEditing] = useState(false);
  return (
    <SectionShell
      groupId={groupId}
      view={view}
      overview
      editing={editing}
      // The dashboard hero: payments due, paid, advances, open tasks and the money actions.
      hero={(blurTarget) => <OwnerHero groupId={groupId} blurTarget={blurTarget} />}
      menuItems={[
        { icon: 'grid-outline', label: t.company.ovEditLayout, onPress: () => setEditing(true) },
      ]}
    >
      <View style={{ paddingHorizontal: 16, gap: 8 }}>
        {/* A refused change (the company's own create, say) with its retry and discard. */}
        <StalledSyncBanner groupId={groupId} />
        <VoiceAddedStrip groupId={groupId} />
      </View>
      {editing ? (
        <LayoutEditor
          role="owner"
          layout={layout}
          onChange={save}
          onReset={reset}
          onDone={() => setEditing(false)}
        />
      ) : (
        <OverviewTop
          groupId={groupId}
          compose={(own) => (
            <>
              <OverviewCards
                layout={layout}
                onEdit={() => setEditing(true)}
                cards={{
                  // The stat tiles moved into the hero; the chips stay.
                  glance: <CompanyChips groupId={groupId} />,
                  needs: (
                    <View style={{ gap: SECTION_GAP }}>
                      <TaskBoard groupId={groupId} />
                      <NeedsAttention groupId={groupId} approvalsOnly />
                    </View>
                  ),
                  // The money actions ride along the hero's foot now (`OwnerHero`).
                  moneyActions: null,
                  comingUp: <ComingUpRow groupId={groupId} />,
                  attendance: own.attendance,
                  attention: own.attention,
                  money: (
                    <View style={{ gap: SECTION_GAP }}>
                      <WorkingCapitalCard groupId={groupId} />
                      <MoneyCards groupId={groupId} />
                    </View>
                  ),
                  upcoming: (
                    <View style={{ gap: SECTION_GAP }}>
                      <OverviewUpcoming groupId={groupId} />
                      <UpcomingTimeOff groupId={groupId} company />
                    </View>
                  ),
                  activity: view.ready ? <RecentCompanyActivity groupId={groupId} /> : null,
                }}
              />
              {own.sheet}
            </>
          )}
        />
      )}
    </SectionShell>
  );
}
