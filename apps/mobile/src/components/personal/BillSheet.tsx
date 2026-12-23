/** The bill card: what is due, Pay (opens where it is really paid), Mark paid, and "repeat monthly" for a one-off bill. */

import { useEffect, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';

import { encodeRecurring, stepOccurrence } from '@waves/core';
import { Badge, Button, iconSize, Row, Sheet, Text, useTheme } from '@waves/ui';

import { TextField } from '@/components/forecast/fields';
import { MarkPaidButton } from '@/components/personal/MarkPaidButton';
import { RowTile } from '@/components/standard';
import { useDueMoney } from '@/components/home/ComingUpHome';
import { useUpsertPersonalRecord } from '@/data/personal';
import { fill, useStrings } from '@/i18n';
import { payBill } from '@/lib/billPay';
import { parsePayLink, payLinkLabel } from '@/lib/billPayLink';
import { isOneOff, type BillOccurrence } from '@/lib/billsMonth';
import { dueCaption } from '@/lib/dueCaption';
import { friendlyError } from '@/lib/errors';
import { router } from '@/lib/navigation';
import { nextDateLabel } from '@/lib/recurringList';
import { useToast } from '@/lib/toast';

export function BillSheet(props: {
  occ: BillOccurrence | null;
  title: string;
  icon: keyof typeof Ionicons.glyphMap;
  today: string;
  dc: string;
  onClose: () => void;
}) {
  const { t } = useStrings();
  // The body (and its data hooks) exists only while a bill is open.
  return (
    <Sheet visible={props.occ !== null} onClose={props.onClose} closeLabel={t.common.close}>
      {props.occ ? <BillBody {...props} occ={props.occ} /> : null}
    </Sheet>
  );
}

function BillBody({
  occ,
  title,
  icon,
  today,
  dc,
  onClose,
}: {
  occ: BillOccurrence;
  title: string;
  icon: keyof typeof Ionicons.glyphMap;
  today: string;
  dc: string;
  onClose: () => void;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const b = t.bills;
  const toast = useToast();
  const fmt = useDueMoney(dc);
  const upsert = useUpsertPersonalRecord();
  // Pay was opened and the person is back: ask once, in place, whether it went through.
  const [awaiting, setAwaiting] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [invalid, setInvalid] = useState(false);
  const key = occ.key;
  useEffect(() => {
    setAwaiting(false);
    setEditing(false);
    setDraft('');
    setInvalid(false);
  }, [key]);

  const rule = occ.rule;
  // A link that synced in from another phone is checked again here, never trusted.
  const link = rule.payLink ? parsePayLink(rule.payLink, occ.currency) : null;
  const save = (data: Parameters<typeof encodeRecurring>[0]): void => {
    upsert
      .mutateAsync({ recordId: rule.id, recordKind: 'recurring', data: encodeRecurring(data) })
      .catch((caught) =>
        toast.show(friendlyError(caught, t.couldNotSave, 'bills.save'), 'negative'),
      );
  };

  return (() => {
    const paid = occ.status === 'paid';
    const tone = paid ? 'brand' : occ.status === 'overdue' ? 'negative' : 'neutral';
    const statusText = paid ? b.paid : dueCaption(locale, occ.inDays, t.moneyRows);
    const amount = fmt(occ.amount, occ.currency);
    return (
      <View style={{ gap: theme.spacing.md }}>
        <Row style={{ gap: theme.spacing.md }}>
          <RowTile tint={theme.color.brandSoft}>
            <Ionicons
              name={paid ? 'checkmark' : icon}
              size={iconSize.xl}
              color={theme.color.brand}
            />
          </RowTile>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="heading" numberOfLines={2}>
              {paid ? fill(b.receipt, { title, amount }) : title}
            </Text>
            <Text variant="caption" tone="muted" numberOfLines={1}>
              {nextDateLabel(occ.date, locale, today)}
              {paid ? '' : ` · ${amount}`}
            </Text>
          </View>
          <Badge label={statusText} tone={tone} />
        </Row>

        {paid ? null : editing ? (
          <View style={{ gap: theme.spacing.sm }}>
            <TextField
              testID="bill-pay-link-input"
              label={b.payLinkLabel}
              value={draft}
              onChangeText={(v) => {
                setDraft(v);
                setInvalid(false);
              }}
              placeholder={occ.currency === 'INR' ? b.payLinkPlaceholderUpi : b.payLinkPlaceholder}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              maxLength={500}
            />
            {invalid ? (
              <Text variant="caption" style={{ color: theme.color.negativeText }}>
                {b.payLinkInvalid}
              </Text>
            ) : null}
            <Button
              testID="bill-pay-link-save"
              label={b.payLinkSave}
              fullWidth
              onPress={() => {
                const parsed = parsePayLink(draft, occ.currency);
                if (!parsed) return setInvalid(true);
                save({ ...rule, payLink: parsed });
                setEditing(false);
              }}
            />
          </View>
        ) : awaiting ? (
          <View style={{ gap: theme.spacing.sm }}>
            <Text variant="body" style={{ fontWeight: '700' }}>
              {b.didItGoThrough}
            </Text>
            <MarkPaidButton rule={rule} date={occ.date} today={today} full />
            <Button
              variant="secondary"
              fullWidth
              label={b.notYet}
              onPress={() => setAwaiting(false)}
            />
          </View>
        ) : (
          <View style={{ gap: theme.spacing.sm }}>
            {link ? (
              <Button
                testID="bill-pay"
                label={`${b.pay} · ${payLinkLabel(link)}`}
                fullWidth
                onPress={async () => {
                  if (await payBill(link, occ.amount, occ.currency)) setAwaiting(true);
                  else toast.show(b.openFailed, 'negative');
                }}
              />
            ) : null}
            <MarkPaidButton
              rule={rule}
              date={occ.date}
              today={today}
              full
              variant={link ? 'secondary' : 'primary'}
            />
            <Row style={{ justifyContent: 'space-between' }}>
              <Pressable
                testID="bill-pay-link-edit"
                accessibilityRole="button"
                hitSlop={8}
                onPress={() => {
                  setDraft(link ?? '');
                  setEditing(true);
                }}
              >
                <Text variant="caption" style={{ color: theme.color.brand, fontWeight: '600' }}>
                  {link ? b.changePayLink : b.addPayLink}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                hitSlop={8}
                onPress={() => {
                  onClose();
                  router.push({ pathname: '/personal/entry', params: { recurringId: rule.id } });
                }}
              >
                <Text variant="caption" style={{ color: theme.color.brand, fontWeight: '600' }}>
                  {t.personalHome.editBill}
                </Text>
              </Pressable>
            </Row>
          </View>
        )}

        {isOneOff(rule) && !editing ? (
          <Row
            style={{
              gap: theme.spacing.md,
              padding: theme.spacing.md,
              borderRadius: theme.radius.md,
              backgroundColor: theme.color.brandSoft,
            }}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="body" style={{ fontWeight: '700' }}>
                {b.trackTitle}
              </Text>
              <Text variant="caption" tone="muted">
                {fill(b.trackBody, { day: String(Number(occ.date.slice(8, 10))) })}
              </Text>
            </View>
            <Button
              testID="bill-track"
              size="sm"
              label={b.trackAction}
              onPress={() => {
                // The existing reminder machinery (plan nudges) reminds about every active, manual monthly rule.
                const repeat = {
                  ...rule,
                  cadence: 'monthly' as const,
                  interval: 1,
                  secondDay: null,
                  anchorDate: occ.date,
                  endDate: null,
                  autoPost: false,
                  active: true,
                };
                save({ ...repeat, nextDate: paid ? stepOccurrence(repeat, occ.date) : occ.date });
                toast.show(b.trackedToast);
              }}
            />
          </Row>
        ) : null}
      </View>
    );
  })();
}
