/**
 * The space pill and its "Switch space" sheet: Personal or one of the viewer's companies.
 * One component for Home and every company header, so the two never drift apart.
 */

import { useEffect, useRef, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSegments } from 'expo-router';
import { Image, Pressable, View } from 'react-native';

import { Text, iconSize, useTheme } from '@waves/ui';

import { useGroupPhotoUrl } from '@/components/GroupPhoto';
import { TopSwitcherAdd, TopSwitcherRow, TopSwitcherSheet } from '@/components/standard';
import { PersonAvatar } from '@/components/PersonAvatar';
import { useGroups, useHomeSummary } from '@/data/hooks';
import { groupLabel, type GroupRow } from '@/data/types';
import { fill, plural, useStrings } from '@/i18n';
import { useViewerId } from '@/lib/auth';
import { measureAnchor } from '@/lib/measureAnchor';
import { usePendingCount } from '@/lib/companyPending';
import { router } from '@/lib/navigation';
import { companyTint, familyTile, switcherRows } from '@/lib/topSwitcher';
import { useToast } from '@/lib/toast';
import { useShowBusiness } from '@/lib/purposeStore';
import { spaceMove, type Space } from '@/lib/spaces';
import { useViewerCompanyIds, useViewerRole } from '@/lib/useCompanyTab';
import { useRememberSpace } from '@/lib/useSpaces';
import { useViewerIdentity } from '@/lib/viewerIdentity';

function FamilyRow({
  group,
  current,
  onPress,
}: {
  group: GroupRow;
  current: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const viewerId = useViewerId();
  const summary = useHomeSummary(viewerId);
  const members = summary.membersFor(group.id);
  const tile = familyTile();
  const [row] = switcherRows(
    [
      {
        id: group.id,
        title: groupLabel(group, members, viewerId),
        subtitle: `${t.spaces.family} · ${plural(locale, summary.memberCountFor(group.id), t.memberCount)}`,
      },
    ],
    current ? group.id : '',
  );
  return (
    <TopSwitcherRow
      row={row}
      settingsLabel={t.company.companySettings}
      onPress={onPress}
      leading={
        <View
          style={{
            width: 32,
            height: 32,
            borderRadius: 9,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.tint[tile.tint].bg,
          }}
        >
          <Ionicons name={tile.icon} size={iconSize.lg} color={theme.tint[tile.tint].ink} />
        </View>
      }
    />
  );
}

const ROLE_KEY = {
  admin: 'owner',
  manager: 'manager',
  vendor: 'vendor',
} as const;

function CompanyRow({
  group,
  current,
  onPress,
  onSettings,
}: {
  group: GroupRow;
  current: boolean;
  onPress: () => void;
  onSettings: () => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const role = useViewerRole(group.id);
  const logo = useGroupPhotoUrl(group.photo_path);
  const roleKey = ROLE_KEY[role as keyof typeof ROLE_KEY] ?? 'employee';
  const count = usePendingCount(group.id);
  const [row] = switcherRows(
    [
      {
        id: group.id,
        title: group.name || t.extras.typeCompany,
        subtitle: `${t.extras.typeCompany} · ${t.spaces[roleKey]}`,
        count,
        hasSettings: true,
      },
    ],
    current ? group.id : '',
  );
  return (
    <TopSwitcherRow
      row={row}
      settingsLabel={t.company.companySettings}
      onPress={onPress}
      onSettings={onSettings}
      leading={
        logo ? (
          <Image source={{ uri: logo }} style={{ width: 32, height: 32, borderRadius: 9 }} />
        ) : (
          <View
            style={{
              width: 32,
              height: 32,
              borderRadius: 9,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: theme.tint[companyTint(group.id)].bg,
            }}
          >
            <Ionicons
              name="business"
              size={iconSize.lg}
              color={theme.tint[companyTint(group.id)].ink}
            />
          </View>
        )
      }
    />
  );
}

/** The "Switch space" sheet: With people, Personal, the viewer's Family spaces, their companies, and Create a new company (only for people who use Waves for business). */
export function SpaceSwitchSheet({
  current,
  open,
  onClose,
  anchorBottom,
  onSelect,
}: {
  current: Space;
  /** Window Y of the trigger's bottom edge (see measureAnchor); omit to open from the top. */
  anchorBottom?: number | null;
  open: boolean;
  onClose: () => void;
  /**
   * Choose a space without leaving the screen (Ask Waves: one chat per space). With it, the
   * sheet lists Personal, Family and Company only, and a pick calls this instead of navigating.
   */
  onSelect?: (space: Space) => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const remember = useRememberSpace();
  const toast = useToast();
  const companyIds = useViewerCompanyIds();
  const showBusiness = useShowBusiness();
  const groups = useGroups().data ?? [];
  const companies = companyIds.flatMap((id) => groups.filter((g) => g.id === id));
  const families = groups.filter((g) => g.type === 'home');
  const segments = useSegments() as readonly string[];
  const viewer = useViewerIdentity();

  // Navigate only once the sheet has fully closed (TopSwitcherSheet onClosed). Moving in the
  // same tick tears down the screen that owns the still-presented Modal (Personal -> With
  // people pops /me), and iOS leaves the orphaned modal on top: every tap dies, app "frozen".
  const afterClose = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (open) afterClose.current = null;
  }, [open]);
  const closeThen = (next: () => void) => {
    afterClose.current = next;
    onClose();
  };

  const go = (space: Space) => {
    if (space === current) return onClose();
    if (onSelect) {
      // After the sheet has closed, like a navigation: the pick may remount the screen that owns it.
      closeThen(() => onSelect(space));
      return;
    }
    remember(space, !families.some((g) => g.id === space));
    const name =
      space === 'personal'
        ? t.homeDash.withPeople
        : space === 'money'
          ? t.spaces.personal
          : [...companies, ...families].find((g) => g.id === space)?.name?.trim() || t.company.tab;
    toast.show(fill(t.spaces.switchedTo, { name }));
    const { href, how } = spaceMove(current, space, segments);
    closeThen(() => router[how](href as never));
  };

  const [withPeopleRow] = switcherRows(
    [{ id: 'personal', title: t.homeDash.withPeople, subtitle: t.spaces.personalBody }],
    current === 'personal' ? 'personal' : '',
  );
  const [moneyRow] = switcherRows(
    [{ id: 'money', title: t.spaces.personal, subtitle: t.spaces.moneyBody }],
    current === 'money' ? 'money' : '',
  );

  return (
    <TopSwitcherSheet
      visible={open}
      onClose={onClose}
      onClosed={() => {
        const next = afterClose.current;
        afterClose.current = null;
        next?.();
      }}
      closeLabel={t.common.close}
      anchorBottom={anchorBottom}
      title={t.spaces.switchTitle}
    >
      {onSelect ? null : (
        <TopSwitcherRow
          row={withPeopleRow}
          settingsLabel={t.account.faceSettings}
          onPress={() => go('personal')}
          leading={<PersonAvatar name={viewer.name} avatarUrl={viewer.avatarUrl} size={32} />}
        />
      )}
      <TopSwitcherRow
        row={moneyRow}
        settingsLabel={t.account.faceSettings}
        onPress={() => go('money')}
        leading={
          <View
            style={{
              width: 32,
              height: 32,
              borderRadius: 9,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: theme.tint.mint.bg,
            }}
          >
            <Ionicons name="wallet-outline" size={iconSize.lg} color={theme.tint.mint.ink} />
          </View>
        }
      />
      {families.map((g) => (
        <FamilyRow key={g.id} group={g} current={g.id === current} onPress={() => go(g.id)} />
      ))}
      {companies.map((g) => (
        <CompanyRow
          key={g.id}
          group={g}
          current={g.id === current}
          onPress={() => go(g.id)}
          onSettings={() => closeThen(() => router.push(`/group/${g.id}/settings`))}
        />
      ))}
      {onSelect || !showBusiness ? null : (
        <TopSwitcherAdd
          label={t.spaces.createTitle}
          onPress={() => closeThen(() => router.push('/new-company'))}
        />
      )}
    </TopSwitcherSheet>
  );
}

/** `current` is 'personal' or the open company's id; `label` is what the pill says. */
export function SpacePill({
  current,
  label,
  plain = false,
  photoPath = null,
  onSelect,
  locked = false,
}: {
  current: Space;
  label: string;
  /** A household's own name: the same pill with the household icon. */
  plain?: boolean;
  /** A company's logo: drawn in the round mark instead of the building icon. */
  photoPath?: string | null;
  /** Pick a space in place (see SpaceSwitchSheet). */
  onSelect?: (space: Space) => void;
  /** Dims the pill and stops it opening (a chat answer is still on its way). */
  locked?: boolean;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const logo = useGroupPhotoUrl(photoPath);
  const [open, setOpen] = useState(false);
  const [anchorBottom, setAnchorBottom] = useState<number | null>(null);
  const pillRef = useRef<View>(null);
  // Every space is always reachable (With people and Personal exist for everyone), so it always switches.
  const switchable = true;

  return (
    <>
      <Pressable
        ref={pillRef}
        accessibilityRole="button"
        accessibilityLabel={switchable ? `${label}, ${t.spaces.pillLabel}` : label}
        disabled={!switchable || locked}
        onPress={() => {
          if (open) return setOpen(false);
          measureAnchor(pillRef, (a) => {
            setAnchorBottom(a ? a.y + a.height : null);
            setOpen(true);
          });
        }}
        style={{
          alignSelf: 'flex-start',
          maxWidth: '100%',
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          paddingVertical: 5,
          paddingStart: 5,
          paddingEnd: 12,
          // A capsule with a round brand mark, like the Home's other pills.
          borderRadius: theme.radius.pill,
          backgroundColor: theme.color.surface,
          borderWidth: 1,
          borderColor: theme.color.border,
          opacity: locked ? 0.5 : 1,
        }}
      >
        <View
          style={{
            width: 30,
            height: 30,
            borderRadius: theme.radius.pill,
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
            // A logo is fitted on white, as everywhere else it is drawn.
            backgroundColor: logo ? '#FFFFFF' : theme.color.brand,
          }}
        >
          {logo ? (
            <Image
              source={{ uri: logo }}
              resizeMode="contain"
              style={{ width: 26, height: 26 }}
              accessibilityIgnoresInvertColors
            />
          ) : (
            <Ionicons
              name={plain ? 'people' : current === 'money' ? 'person' : 'business'}
              size={iconSize.sm}
              color={theme.color.onBrand}
            />
          )}
        </View>
        <Text numberOfLines={1} style={{ fontWeight: '700', flexShrink: 1 }}>
          {label}
        </Text>
        {switchable ? (
          <Ionicons
            name={open ? 'chevron-up' : 'chevron-down'}
            size={iconSize.md}
            color={theme.color.text}
          />
        ) : null}
      </Pressable>
      {switchable ? (
        <SpaceSwitchSheet
          current={current}
          open={open}
          anchorBottom={anchorBottom}
          onClose={() => setOpen(false)}
          onSelect={onSelect}
        />
      ) : null}
    </>
  );
}
