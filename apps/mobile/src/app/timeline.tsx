/**
 * Your timeline: every expense you can see, across every group, as a day-by-day
 * list or as places on a map, with one switch between the two.
 *
 * Reached from an expense ("Timeline" in its facts, "See on my map" on its
 * place), and it opens on that expense: scrolled to it and outlined in the list,
 * centred and selected on the map. The filters (range, group, only mine) and
 * the switch are shared, so turning to the map keeps the same set of bills.
 *
 * Everything is read from the local mirror (`useMyTimeline`), so it works with
 * no network. The decisions are pure and tested in lib/timeline.ts.
 */

import { useLocalSearchParams } from 'expo-router';

import { Screen } from '@waves/ui';

import { PlainHeader } from '@/components/standard';
import { TimelineBody } from '@/components/timeline/TimelineBody';
import { useStrings } from '@/i18n';

export default function TimelineScreen() {
  const { t } = useStrings();
  const params = useLocalSearchParams<{ focus?: string; view?: string }>();
  const focusId = typeof params.focus === 'string' && params.focus ? params.focus : null;

  return (
    <Screen edges={[]}>
      <PlainHeader title={t.timeline.title} />

      <TimelineBody focusId={focusId} initialView={params.view === 'map' ? 'map' : 'timeline'} />
    </Screen>
  );
}
