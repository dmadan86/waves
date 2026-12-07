'use client';

import { AppFrame } from '@/components/AppFrame';
import { MePage } from '@/components/MePage';
import { Section } from '@/components/Shell';
import { guardWebRoute } from '@/lib/webFeatures';

export default function Page() {
  guardWebRoute('/me');
  return (
    <AppFrame current={Section.Me}>{({ profileId }) => <MePage profileId={profileId} />}</AppFrame>
  );
}
