'use client';

import { AppFrame } from '@/components/AppFrame';
import { Section } from '@/components/Shell';
import { StatementImport } from '@/components/StatementImport';
import { guardWebRoute } from '@/lib/webFeatures';

export default function Page() {
  guardWebRoute('/me/import');
  return (
    <AppFrame current={Section.Me}>
      {({ profileId }) => <StatementImport profileId={profileId} />}
    </AppFrame>
  );
}
