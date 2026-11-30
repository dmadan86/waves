/**
 * Needs your attention from the stored snapshot. The rest of the body is the live
 * `SpacesGrid` fed `stored`, so the swap to live data changes figures in place.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';

import { iconSize, Text, useTheme } from '@waves/ui';

import { BALANCE_MASK } from '@/components/home/ScenicBalanceCard';
import { ListCard, ListItem, ListPill, RowTile } from '@/components/standard';
import { CardTitle } from '@/components/personal/PersonalHomeParts';
import { fill, useStrings } from '@/i18n';
import type { HomeSnapshot, SnapRow } from '@/lib/homeSnapshot';
import { router } from '@/lib/navigation';

/** A Needs you row as the live `NeedRow` lays it out, with a disabled pill. */
function SnapNeedRow({ row, first, hidden }: { row: SnapRow; first: boolean; hidden: boolean }) {
  const theme = useTheme();
  const { t } = useStrings();
  const h = t.homeToday;
  const isBill = row.icon === 'alert-circle-outline' || row.icon === 'home-outline';
  const tint = !isBill
    ? theme.tint.peach
    : row.icon === 'alert-circle-outline'
      ? theme.tint.coral
      : theme.tint.mint;
  const amount = row.amountText ? (hidden ? BALANCE_MASK : row.amountText) : '';
  // Same wording as the live `NeedRow`.
  const sub = isBill
    ? fill(h.dueOn, { date: row.memberLabel })
    : row.icon === 'person-outline'
      ? fill(row.memberLabel === t.youAreOwed ? h.owesYouSub : h.youOweSub, { amount })
      : '';
  return (
    <ListItem
      accessibilityLabel={row.title}
      onPress={() => row.href && router.push(row.href as never)}
      divider={!first}
      leading={
        <RowTile tint={tint.bg}>
          <Ionicons
            name={(row.icon ?? 'receipt-outline') as never}
            size={iconSize.md}
            color={tint.ink}
          />
        </RowTile>
      }
      title={row.title}
      subtitle={sub || undefined}
      trailing={
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
          {isBill && amount ? <Text style={{ fontWeight: '600' }}>{amount}</Text> : null}
          <ListPill
            label={row.directionLabel}
            disabled
            onPress={() => {}}
            filled={row.strong === true}
          />
        </View>
      }
    />
  );
}

/** Needs your attention from the stored frame, laid out as the live `NeedsYouCard`. */
export function SnapshotNeeds({ snapshot, hidden }: { snapshot: HomeSnapshot; hidden: boolean }) {
  const theme = useTheme();
  const { t } = useStrings();
  const h = t.homeToday;
  return (
    <View style={{ gap: theme.spacing.sm }}>
      {snapshot.needs.length ? (
        <CardTitle
          title={h.needsYou}
          action={h.seeAll}
          onAction={() => router.push('/needs')}
          count={snapshot.needsTotal}
        />
      ) : null}
      <ListCard>
        {snapshot.needs.length ? (
          snapshot.needs.map((row, i) => (
            <SnapNeedRow key={row.key} row={row} first={i === 0} hidden={hidden} />
          ))
        ) : (
          <View
            accessible
            accessibilityLabel={h.nothingNeeds}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: theme.spacing.md,
              padding: theme.spacing.md,
              backgroundColor: theme.color.positiveSoft,
            }}
          >
            <Ionicons name="checkmark-circle" size={iconSize.lg} color={theme.color.positive} />
            <Text style={{ fontWeight: '700', color: theme.color.positive }}>{h.nothingNeeds}</Text>
          </View>
        )}
      </ListCard>
    </View>
  );
}
