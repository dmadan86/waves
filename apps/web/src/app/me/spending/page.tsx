'use client';

import { AppFrame } from '@/components/AppFrame';
import { Section } from '@/components/Shell';
import { SpendingDashboard } from '@/components/SpendingDashboard';
import { guardWebRoute } from '@/lib/webFeatures';

export default function Page() {
  guardWebRoute('/me/spending');
  return (
    <AppFrame current={Section.Me}>
      {({ profileId }) => <SpendingDashboard profileId={profileId} />}
    </AppFrame>
  );
}
