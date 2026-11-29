/** Small pieces the vendor screens share: status chip, money/date formatting, PDF labels. */
import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';

import type { VendorStatus } from '@waves/core';
import { Text, useTheme } from '@waves/ui';

import { companyInk, type CompanyInk } from '@/components/company/ink';

import { useMoney } from '@/components/company/dashboard/parts';
import { useStrings } from '@/i18n';
import { showDate } from '@/lib/expenseDay';

/** Chip colours: [text, fill]. */
export const tones = (ci: CompanyInk) =>
  ({
    good: [ci.green, ci.greenSoft],
    bad: [ci.red, ci.redSoft],
    warn: [ci.amber, ci.amberSoft],
    info: [ci.violet, ci.violetSoft],
  }) as const;

export function Pill({
  label,
  tone,
  icon,
}: {
  label: string;
  tone?: keyof ReturnType<typeof tones>;
  icon?: keyof typeof Ionicons.glyphMap;
}) {
  const theme = useTheme();
  const [ink, fill] = tone
    ? tones(companyInk(theme))[tone]
    : [theme.color.textMuted, theme.color.surfaceMuted];
  return (
    <View
      style={{
        alignSelf: 'flex-start',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        borderRadius: theme.radius.sm,
        paddingHorizontal: theme.spacing.sm,
        paddingVertical: 2,
        backgroundColor: fill,
      }}
    >
      {icon ? <Ionicons name={icon} size={12} color={ink} /> : null}
      <Text variant="micro" style={{ color: ink, fontWeight: '600' }}>
        {label}
      </Text>
    </View>
  );
}

export function StatusChip({ status }: { status: VendorStatus }) {
  const { t } = useStrings();
  const s = t.companyVendors;
  return status === 'settled' ? (
    <Pill label={s.settled} tone="good" />
  ) : status === 'overdue' ? (
    <Pill label={s.statusOverdue} tone="bad" />
  ) : status === 'toReview' ? (
    <Pill label={s.statusToReview} tone="warn" />
  ) : (
    <Pill label={s.statusToPay} />
  );
}

export function useVendorFormat(currency: string) {
  const { locale } = useStrings();
  const money = useMoney(currency);
  return { money, date: (iso: string) => showDate(iso, locale) };
}

export function useMethodLabels(): Record<string, string> {
  const { t } = useStrings();
  const s = t.companyVendors;
  return { upi: s.mUpi, bank: s.mBank, cash: s.mCash, other: s.mOther };
}
