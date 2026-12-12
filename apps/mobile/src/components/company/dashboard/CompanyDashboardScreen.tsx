/**
 * A company's front screen on the one dashboard shell Home and Personal use: the company's
 * logo and name (the name opens the space switcher), one line under it, the bell for this
 * company's activity and the ⋮; then the hero the role passes (its figures and actions)
 * and the Overview's cards underneath. Waves records money; it never moves it.
 */
import { useState, type ReactNode, type RefObject } from 'react';
import type Ionicons from '@expo/vector-icons/Ionicons';
import { Image, Pressable, View } from 'react-native';

import { useTheme } from '@waves/ui';

import { BUILDING_ART } from '@/components/company/dashboard/art';
import { companyMenuItems, RolePill } from '@/components/company/dashboard/parts';
import { CompanyStorageBanner } from '@/components/company/CompanyStorageBanner';
import { ReportCompanySheet, SuspendedBanner } from '@/components/company/SuspendedBanner';
import {
  DashboardHeader,
  useDashboardSwitch,
  type DashboardHeaderAction,
} from '@/components/dashboard/DashboardHeader';
import { DashboardScreen, type DashboardListParts } from '@/components/dashboard/DashboardScreen';
import { useGroupPhotoUrl } from '@/components/GroupPhoto';
import { OverflowMenu, type OverflowMenuItem } from '@/components/OverflowMenu';
import { SpaceSwitchSheet } from '@/components/SpaceSwitcher';
import { useCompanyActivityUnread } from '@/data/companyActivity';
import type { CompanyView } from '@/data/companyEntries';
import { useGroup } from '@/data/hooks';
import { useStrings } from '@/i18n';
import { router } from '@/lib/navigation';
import { useOverflowAnchor } from '@/lib/useOverflowAnchor';
import { useVoiceDefaultSpace } from '@/lib/voiceSpaceStore';
import { SECTION_GAP } from '@/components/standard/sectionGap';

const MARK = 44;

export function CompanyDashboardScreen({
  groupId,
  view,
  subtitle,
  pill,
  showGear,
  menuItems,
  overview = false,
  mic = false,
  bell = overview,
  actions: ownActions = [],
  subtitleIcon = 'business-outline',
  hero,
  list,
  overlays,
  children,
}: {
  groupId: string;
  view: CompanyView;
  subtitle: string;
  /** A role pill after the subtitle (Manager). */
  pill?: string;
  /** Owners: Business settings in the ⋮, and the logo opens them. */
  showGear: boolean;
  /** The screen's own ⋮ rows (Edit layout); Export and Report when none. */
  menuItems?: readonly OverflowMenuItem[];
  /** The Overview of the company bar: the bell, and the storage banner for admins. */
  overview?: boolean;
  /** "Speak an expense" into this company from the header. */
  mic?: boolean;
  /** The bell for this company's activity: the Overview and every company-bar tab root. */
  bell?: boolean;
  /** A bar tab's own round buttons (Team's add), before the bell. */
  actions?: readonly DashboardHeaderAction[];
  /** The glyph before the subtitle line: the company, or the bar tab's own. */
  subtitleIcon?: keyof typeof Ionicons.glyphMap;
  /** The card riding on the photo: the Overview's hero, or a bar tab's first card. */
  hero: (blurTarget: RefObject<View | null>) => ReactNode;
  /** A list body instead of `children` (see `DashboardScreen`). */
  list?: (parts: DashboardListParts) => ReactNode;
  overlays?: ReactNode;
  children?: ReactNode;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const { group } = useGroup(groupId);
  const logo = useGroupPhotoUrl(group.data?.photo_path ?? null);
  const unread = useCompanyActivityUnread(groupId);
  const spaceSwitch = useDashboardSwitch();
  const menu = useOverflowAnchor();
  const [menuOpen, setMenuOpen] = useState(false);
  const [reporting, setReporting] = useState(false);
  const { defaultId: voiceDefaultId, setDefault: setVoiceDefault } = useVoiceDefaultSpace();
  const name = view.name || t.extras.typeCompany;
  const openSettings = () => router.push(`/group/${groupId}/settings`);

  const actions: DashboardHeaderAction[] = [
    ...ownActions,
    ...(bell
      ? [
          {
            key: 'activity',
            icon: 'notifications-outline' as const,
            // The dot reads "new" to a screen reader (DashboardHeader).
            label: t.company.ovBell,
            dot: unread > 0,
            onPress: () => router.push(`/group/${groupId}/company-activity`),
          },
        ]
      : []),
    ...(mic && !view.suspended
      ? [
          {
            key: 'mic',
            icon: 'mic-outline' as const,
            label: t.company.voiceAdd,
            onPress: () => router.push({ pathname: '/voice', params: { group: groupId } }),
          },
        ]
      : []),
    {
      key: 'more',
      icon: 'ellipsis-vertical',
      label: t.group.more,
      buttonRef: menu.ref,
      onPress: () => menu.open(() => setMenuOpen(true)),
    },
  ];

  // A logo is fitted on white, as everywhere else it is drawn; the building art fills.
  const mark = (
    <Image
      source={logo ? { uri: logo } : BUILDING_ART}
      resizeMode={logo ? 'contain' : 'cover'}
      accessibilityIgnoresInvertColors
      style={{
        width: MARK,
        height: MARK,
        borderRadius: MARK / 2,
        backgroundColor: theme.color.surface,
      }}
    />
  );

  return (
    <DashboardScreen
      extraBottom={theme.spacing.lg}
      overlays={
        <>
          <OverflowMenu
            visible={menuOpen}
            onClose={() => setMenuOpen(false)}
            anchor={menu.anchor}
            items={companyMenuItems({
              t,
              groupId,
              showGear,
              voiceDefaultId,
              setVoiceDefault,
              menuItems,
              onReport: () => setReporting(true),
            })}
          />
          <ReportCompanySheet
            groupId={groupId}
            visible={reporting}
            onClose={() => setReporting(false)}
          />
          <SpaceSwitchSheet
            current={groupId}
            open={spaceSwitch.open}
            anchorBottom={spaceSwitch.anchorBottom}
            onClose={spaceSwitch.close}
          />
          {overlays}
        </>
      }
      header={(ink, solid) => (
        <DashboardHeader
          ink={ink}
          solid={solid}
          leading={
            showGear ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t.company.companySettings}
                onPress={openSettings}
                hitSlop={4}
              >
                {mark}
              </Pressable>
            ) : (
              <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                {mark}
              </View>
            )
          }
          title={name}
          titleRef={spaceSwitch.ref}
          onTitlePress={spaceSwitch.toggle}
          expanded={spaceSwitch.open}
          subtitleIcon={subtitleIcon}
          subtitle={subtitle}
          accessory={pill ? <RolePill label={pill} /> : null}
          actions={actions}
        />
      )}
      card={hero}
      list={list}
    >
      <View style={{ paddingTop: theme.spacing.sm, gap: SECTION_GAP }}>
        {view.suspended ? <SuspendedBanner groupId={groupId} /> : null}
        {overview && view.isAdmin ? <CompanyStorageBanner groupId={groupId} /> : null}
        {children}
      </View>
    </DashboardScreen>
  );
}
