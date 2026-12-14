/**
 * Where the scenic look applies. The personal social screens (Home, Friends,
 * groups, people) keep the photo-and-glass design; company screens, the
 * Personal money tab and settings use the calm system. Their front screens (Personal's
 * Home, a company's Overview) wear Home's dashboard, which brings its own scenic tokens
 * (`components/dashboard/DashboardScreen`). `ScenicTheme` serves the
 * old tokens to one subtree, so a screen opts in by wrapping its default export.
 */

import type { ComponentType } from 'react';
import { useLocalSearchParams } from 'expo-router';

import { hasHouseholdHome } from '@waves/core';
import { ScenicTheme } from '@waves/ui';
import { GroupType } from '@/data/types';

import { useGroup } from '@/data/hooks';
import { useCalmScreens } from '@/lib/calmScreens';

/** A screen that is always scenic (Home, Friends, person pages). */
export function withScenic<P extends object>(Screen: ComponentType<P>): ComponentType<P> {
  function Scenic(props: P) {
    return (
      <ScenicTheme>
        <Screen {...props} />
      </ScenicTheme>
    );
  }
  return Scenic;
}

/** A /group/[id]/... screen: scenic for trips and friends, calm for a company's and a household's (Personal's own look). */
export function withScenicGroup<P extends object>(Screen: ComponentType<P>): ComponentType<P> {
  function ScenicGroup(props: P) {
    const { id } = useLocalSearchParams<{ id?: string }>();
    const { group } = useGroup(id ?? '');
    // The calm screens carry their own page; the scenic theme would tint it lavender.
    const calm = useCalmScreens();
    if (group.data?.type === GroupType.Company || hasHouseholdHome(group.data) || calm)
      return <Screen {...props} />;
    return (
      <ScenicTheme>
        <Screen {...props} />
      </ScenicTheme>
    );
  }
  return ScenicGroup;
}
