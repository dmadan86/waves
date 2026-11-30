/**
 * The space pill and its "Switch space" sheet: Personal or one of the viewer's companies.
 * One component for Home and every company header, so the two never drift apart.
 */

import { useRef, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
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
import type { Space } from '@/lib/spaces';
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
  const tile = familyTile(group.type);
  const [row] = switcherRows(
    [
      {
        id: group.id,
        title: groupLabel(group, members, viewerId),
        subtitle:
          group.type === 'couple'
            ? t.spaces.couple
            : `${t.spaces.family} · ${plural(locale, summary.memberCountFor(group.id), t.memberCount)}`,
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
            width: 40,
            height: 40,
            borderRadius: 11,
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
          <Image source={{ uri: logo }} style={{ width: 40, height: 40, borderRadius: 11 }} />
        ) : (
          <View
            style={{
              width: 40,
              height: 40,
              borderRadius: 11,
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

/** The "Switch space" sheet: Personal, the viewer's Family and Couple spaces, their companies, and Create a new company. */
export function SpaceSwitchSheet({
  current,
  open,
  onClose,
  anchorBottom,
}: {
  current: Space;
  /** Window Y of the trigger's bottom edge (see measureAnchor); omit to open from the top. */
  anchorBottom?: number | null;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useStrings();
  const remember = useRememberSpace();
  const toast = useToast();
  const companyIds = useViewerCompanyIds();
  const groups = useGroups().data ?? [];
  const companies = companyIds.flatMap((id) => groups.filter((g) => g.id === id));
  const families = groups.filter((g) => g.type === 'home' || g.type === 'couple');
  const personal = current === 'personal';
  const viewer = useViewerIdentity();

  const go = (space: Space) => {
    onClose();
    if (space === current) return;
    remember(space);
    const name =
      space === 'personal'
        ? t.spaces.personal
        : companies.find((g) => g.id === space)?.name?.trim() || t.company.tab;
    toast.show(fill(t.spaces.switchedTo, { name }));
    const href = space === 'personal' ? '/' : `/group/${space}`;
    if (personal) router.push(href);
    else if (space === 'personal') router.navigate('/');
    else router.replace(href);
  };

  const [personalRow] = switcherRows(
    [{ id: 'personal', title: t.spaces.personal, subtitle: t.spaces.personalBody }],
    personal ? 'personal' : '',
  );

  return (
    <TopSwitcherSheet
      visible={open}
      onClose={onClose}
      closeLabel={t.common.close}
      anchorBottom={anchorBottom}
      title={t.spaces.pillLabel}
      subtitle={t.spaces.pillSubtitle}
    >
      <TopSwitcherRow
        row={personalRow}
        settingsLabel={t.account.faceSettings}
        onPress={() => go('personal')}
        leading={<PersonAvatar name={viewer.name} avatarUrl={viewer.avatarUrl} size={40} />}
      />
      {families.map((g) => (
        <FamilyRow
          key={g.id}
          group={g}
          current={g.id === current}
          onPress={() => {
            onClose();
            if (g.id !== current) router.push(`/group/${g.id}`);
          }}
        />
      ))}
      {companies.map((g) => (
        <CompanyRow
          key={g.id}
          group={g}
          current={g.id === current}
          onPress={() => go(g.id)}
          onSettings={() => {
            onClose();
            router.push(`/group/${g.id}/settings`);
          }}
        />
      ))}
      <TopSwitcherAdd
        label={t.spaces.createTitle}
        onPress={() => {
          onClose();
          router.push('/new-company');
        }}
      />
    </TopSwitcherSheet>
  );
}

/** `current` is 'personal' or the open company's id; `label` is what the pill says. */
export function SpacePill({
  current,
  label,
  plain = false,
}: {
  current: Space;
  label: string;
  /** A household's own name: the same pill, but nothing to switch to. */
  plain?: boolean;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const [open, setOpen] = useState(false);
  const [anchorBottom, setAnchorBottom] = useState<number | null>(null);
  const pillRef = useRef<View>(null);
  const companyIds = useViewerCompanyIds();
  // Only-groups users have nothing to switch to: a plain label, no chevron, no sheet.
  const switchable = companyIds.length > 0 && !plain;
  const personal = current === 'personal';

  return (
    <>
      <Pressable
        ref={pillRef}
        accessibilityRole="button"
        accessibilityLabel={switchable ? `${label}, ${t.spaces.pillLabel}` : label}
        disabled={!switchable}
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
          paddingVertical: 8,
          paddingHorizontal: 12,
          borderRadius: theme.radius.sm,
          backgroundColor: theme.color.surface,
          borderWidth: 1,
          borderColor: theme.color.border,
        }}
      >
        <Ionicons
          name={plain ? 'people-circle' : personal ? 'person-circle' : 'business'}
          size={iconSize.lg}
          color={theme.color.brand}
        />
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
        />
      ) : null}
    </>
  );
}
