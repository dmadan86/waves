/** Add a tenant to a vacant property: the tenancy questions of the add flow, one at a time. */
import { useState } from 'react';
import { useLocalSearchParams } from 'expo-router';

import { RecordMissing } from '@/components/wealth/parts';
import { PersonalGuard } from '@/components/PersonalGuard';
import { TENANT_STEPS, TenantFlow } from '@/components/wealth/TenantFlow';
import { todayIso } from '@/data/personal';
import { useMyMemberId, usePersonalWealth, useWealthWrites } from '@/data/personalWealth';
import { useAuth } from '@/lib/auth';
import { router } from '@/lib/navigation';
import { friendlyError } from '@/lib/errors';
import { useToast } from '@/lib/toast';
import { writesReady } from '@/lib/rentalScope';
import { useStrings } from '@/i18n';
import { regionOf } from '@/lib/wealthPlan';

function TenantBody() {
  const { id, space } = useLocalSearchParams<{ id: string; space?: string }>();
  const { profile } = useAuth();
  const { properties } = usePersonalWealth(space);
  const writes = useWealthWrites(space);
  const memberId = useMyMemberId(space);
  const toast = useToast();
  const { t } = useStrings();
  const [today] = useState(() => todayIso());
  const prop = properties.find((p) => p.id === id);
  // The group member id loads after the records: wait, so a finished form is never dropped.
  if (!prop) return <RecordMissing title={t.wealth.rentals} />;
  if (!writesReady(space, memberId)) return null;
  return (
    <TenantFlow
      currency={prop.currency}
      region={regionOf(profile?.country_code)}
      today={today}
      offset={0}
      total={TENANT_STEPS}
      onSkip={() => router.back()}
      onDone={(tenant) => {
        void writes.addTenant(prop, tenant, today).then(
          () => router.back(),
          (error) =>
            toast.show(friendlyError(error, t.couldNotSave, 'rentals.tenant.add'), 'negative'),
        );
      }}
    />
  );
}

export default function AddTenantScreen() {
  return (
    <PersonalGuard>
      <TenantBody />
    </PersonalGuard>
  );
}
