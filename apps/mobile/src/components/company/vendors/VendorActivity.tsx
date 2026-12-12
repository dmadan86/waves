import Ionicons from '@expo/vector-icons/Ionicons';

import { receiptLabel, sortVendorLines, vendorLineCounts, type VendorLine } from '@waves/core';
import { iconSize, Text, useTheme } from '@waves/ui';

import { companyInk } from '@/components/company/ink';
import { Pill, tones, useMethodLabels } from '@/components/company/vendors/parts';
import { ListCard, ListItem, RowTile } from '@/components/standard';
import { useStrings } from '@/i18n';
import { router } from '@/lib/navigation';

/** The vendor's lines, newest first. Every row opens its detail: a payment its receipt, the rest the line. */
export function VendorActivity({
  groupId,
  lines,
  money,
  date,
  billsOnly = false,
}: {
  groupId: string;
  lines: readonly VendorLine[];
  money: (amount: bigint) => string;
  date: (iso: string) => string;
  billsOnly?: boolean;
}) {
  const theme = useTheme();
  const ci = companyInk(theme);
  const { t } = useStrings();
  const s = t.companyVendors;
  const methods = useMethodLabels();
  const rows = sortVendorLines(billsOnly ? lines.filter((l) => l.kind === 'bill') : lines);
  return (
    <ListCard>
      {rows.length === 0 ? (
        <Text tone="muted" style={{ padding: theme.spacing.md }}>
          {s.historyEmpty}
        </Text>
      ) : null}
      {rows.map((line, index) => {
        const [ink, tint] =
          line.kind === 'payment'
            ? tones(ci).good
            : line.kind === 'advance'
              ? tones(ci).warn
              : ([theme.color.brand, theme.color.brandSoft] as const);
        const status =
          line.pending || line.status === 'pending'
            ? s.pending
            : line.status === 'rejected'
              ? s.rejected
              : line.disputedAt
                ? s.notReceived
                : billsOnly
                  ? s.confirmed
                  : null;
        const tone = !vendorLineCounts(line)
          ? theme.color.textMuted
          : line.kind === 'bill'
            ? theme.color.text
            : tones(ci).good[0];
        const lineTitle =
          line.kind === 'payment' && line.receiptNo
            ? `${s.payment} ${receiptLabel(line.receiptNo)}`
            : s[line.kind];
        return (
          <ListItem
            key={line.id}
            divider={index > 0}
            leading={
              <RowTile tint={tint}>
                <Ionicons
                  name={
                    line.kind === 'payment'
                      ? 'checkmark-circle-outline'
                      : line.kind === 'advance'
                        ? 'arrow-up-circle-outline'
                        : 'document-text-outline'
                  }
                  size={iconSize.lg}
                  color={ink}
                />
              </RowTile>
            }
            title={lineTitle}
            titleAccessory={
              status ? (
                <Pill
                  label={status}
                  tone={
                    line.status === 'rejected' || (line.disputedAt && !line.pending)
                      ? 'bad'
                      : undefined
                  }
                />
              ) : undefined
            }
            subtitle={[date(line.occurredOn), line.method ? methods[line.method] : line.note]
              .filter(Boolean)
              .join(' · ')}
            // Only a counted line reads in full ink: a rejected bill is struck through and a
            // pending one muted, so neither looks like part of the balance.
            amount={
              <Text
                tabular
                style={{
                  fontWeight: '600',
                  color: tone,
                  textDecorationLine: line.status === 'rejected' ? 'line-through' : 'none',
                }}
              >
                {`${line.kind === 'bill' ? '+' : '−'}${money(line.amount)}`}
              </Text>
            }
            accessibilityLabel={[
              lineTitle,
              status,
              `${line.kind === 'bill' ? '+' : '−'}${money(line.amount)}`,
            ]
              .filter(Boolean)
              .join(', ')}
            chevron
            onPress={() =>
              router.push(
                line.kind === 'payment'
                  ? `/group/${groupId}/company-vendor-receipt?entryId=${line.id}`
                  : `/group/${groupId}/company-vendor-line?entryId=${line.id}`,
              )
            }
          />
        );
      })}
    </ListCard>
  );
}
