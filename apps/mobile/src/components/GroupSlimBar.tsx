import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';

import { directionalIcon, iconSize, MoneyText, Row, Text, useTheme } from '@waves/ui';

import { BALANCE_MASK } from '@/components/home/ScenicBalanceCard';
import { GroupPhoto } from '@/components/GroupPhoto';
import { useStrings } from '@/i18n';
import { useBalanceHidden } from '@/lib/balanceHidden';
import { router, useGoBack } from '@/lib/navigation';
import { PHOTO_INK } from '@/lib/photoInk';
import type { GroupRow } from '@/data/types';

/** The group hero folded to one row: back, tile, name and balance, add expense. */
export function GroupSlimBar({
  groupId,
  group,
  name,
  currency,
  myBalance,
  verdict,
  hidden: hiddenOverride,
  onBack,
  onSearch,
}: {
  groupId: string;
  group: GroupRow;
  name: string;
  currency: string;
  myBalance: bigint;
  /** Overrides the verdict line (families). */
  verdict?: string;
  /** Overrides the dashboard balance mask. */
  hidden?: boolean;
  /** Overrides the Back press. */
  onBack?: () => void;
  onSearch?: () => void;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const defaultBack = useGoBack();
  const goBack = onBack ?? defaultBack;
  const { hidden: stored, ready } = useBalanceHidden();
  const masked = hiddenOverride ?? (stored || !ready);
  const ink = PHOTO_INK;
  const whole = myBalance < 0n ? -myBalance : myBalance;
  return (
    <Row style={{ flex: 1, gap: theme.spacing.sm, alignItems: 'center' }}>
      <Pressable
        onPress={goBack}
        accessibilityRole="button"
        accessibilityLabel={t.common.back}
        hitSlop={10}
      >
        <Ionicons name={directionalIcon('chevron-back')} size={iconSize.xl} color={ink} />
      </Pressable>
      <GroupPhoto
        photoPath={group.photo_path}
        emoji={group.cover_emoji}
        color={group.cover_color}
        size={32}
        background={theme.color.onBrand}
      />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text
          accessibilityRole="header"
          numberOfLines={1}
          style={{ color: ink, fontSize: 16, lineHeight: 20, fontWeight: '700' }}
        >
          {name}
        </Text>
        <Row style={{ alignItems: 'center', gap: theme.spacing.xs }}>
          <Text
            numberOfLines={1}
            style={{ color: ink, fontSize: 12, lineHeight: 16, opacity: 0.9 }}
          >
            {verdict ??
              (myBalance === 0n ? t.allSettled : myBalance > 0n ? t.youAreOwed : t.youOwe)}
          </Text>
          {myBalance === 0n ? null : masked ? (
            <Text style={{ color: ink, fontSize: 12, lineHeight: 16, fontWeight: '700' }}>
              {BALANCE_MASK}
            </Text>
          ) : (
            <MoneyText
              amount={whole}
              currency={currency}
              locale={locale}
              mode="balance"
              fadeFraction={false}
              variant="caption"
              tone="default"
              numberOfLines={1}
              style={{ color: ink, fontSize: 12, lineHeight: 16, fontWeight: '700' }}
            />
          )}
        </Row>
      </View>
      {onSearch ? (
        <Pressable
          onPress={onSearch}
          accessibilityRole="button"
          accessibilityLabel={t.group.searchExpenses}
          hitSlop={4}
          style={{
            width: 36,
            height: 36,
            borderRadius: 18,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.color.brand,
          }}
        >
          <Ionicons name="search" size={iconSize.md} color={theme.color.onBrand} />
        </Pressable>
      ) : null}
      <Pressable
        hitSlop={4}
        onPress={() => router.push(`/group/${groupId}/add-expense`)}
        accessibilityRole="button"
        accessibilityLabel={t.addExpense}
        style={{
          width: 36,
          height: 36,
          borderRadius: 18,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.color.brand,
        }}
      >
        <Ionicons name="add" size={iconSize.xl} color={theme.color.onBrand} />
      </Pressable>
    </Row>
  );
}
