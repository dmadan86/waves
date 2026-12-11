import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';
import { Text, useTheme } from '@waves/ui';
import { format } from '@waves/core';
import { ListRow, SectionHeader, StandardCard } from '@/components/standard';
import type { OverflowMenuItem } from '@/components/OverflowMenu';
import { RowMenu } from '@/components/company/listParts';
import {
  useCalendarAccess,
  useRemoveEvent,
  useRemoveHoliday,
  useRemoveLeave,
  type MirrorEvent,
  type MirrorHoliday,
  type MirrorLeave,
} from '@/data/companyCalendar';
import type { CalendarItem } from '@/data/companyCalendarItems';
import { useCompanyEntries } from '@/data/companyEntries';
import { displayName } from '@/data/types';
import { useStrings } from '@/i18n';
import { useDialog } from '@/lib/dialog';
import { todayIso } from '@/lib/expenseForm';
import { router } from '@/lib/navigation';
import { dateTimeFormat } from '@/lib/dateTimeFormat';
import { clockText } from '@/lib/overviewMath';

export function CompanyCalendarAgenda({
  groupId,
  items,
  selectedDay,
  onOpenLeave,
  onOpenEvent,
  onOpenHoliday,
  onAdd,
}: {
  groupId: string;
  items: readonly CalendarItem[];
  selectedDay: string | null;
  onOpenLeave: (leave: MirrorLeave) => void;
  /** Left out when the viewer cannot edit: the row then has nothing to open. */
  onOpenEvent?: (event: MirrorEvent) => void;
  onOpenHoliday?: (holiday: MirrorHoliday) => void;
  /** The calendar's one add action (Holiday / Event / Leave); absent while suspended. */
  onAdd?: (() => void) | undefined;
}) {
  const { t, locale } = useStrings();
  const theme = useTheme();
  const access = useCalendarAccess(groupId);
  const company = useCompanyEntries(groupId);
  const removeLeave = useRemoveLeave(groupId);
  const removeEvent = useRemoveEvent(groupId);
  const removeHoliday = useRemoveHoliday(groupId);
  const { confirm, notify } = useDialog();
  const visible = items.filter((item) =>
    selectedDay ? item.day === selectedDay : item.day >= todayIso(),
  );
  const title = selectedDay
    ? t.calendar.agendaFor.replace(
        '{date}',
        dateTimeFormat(locale, {
          month: 'short',
          day: 'numeric',
          timeZone: 'UTC',
        }).format(new Date(`${selectedDay}T00:00:00Z`)),
      )
    : t.calendar.upcoming;
  const icons: Record<CalendarItem['subKind'], keyof typeof Ionicons.glyphMap> = {
    holiday: 'sunny-outline',
    leave: 'airplane-outline',
    wage: 'cash-outline',
    vendor_bill: 'receipt-outline',
    customer_bill: 'document-text-outline',
    advance: 'wallet-outline',
    recurring: 'repeat-outline',
    task: 'briefcase-outline',
    event: 'calendar-outline',
    birthday: 'gift-outline',
    anniversary: 'ribbon-outline',
  };
  const icon = (kind: CalendarItem['subKind']): keyof typeof Ionicons.glyphMap => icons[kind];
  const open = (item: CalendarItem) => {
    if (item.route) router.push(`/group/${groupId}/${item.route}` as never);
    else if (item.subKind === 'leave' && item.ref && 'startDay' in item.ref)
      onOpenLeave(item.ref as MirrorLeave);
    else if (item.subKind === 'holiday' && item.ref && 'startDay' in item.ref)
      onOpenHoliday?.(item.ref as MirrorHoliday);
    else if (item.subKind === 'event' && item.ref && 'day' in item.ref && 'people' in item.ref)
      onOpenEvent?.(item.ref);
  };
  const canOpen = (item: CalendarItem) =>
    !!item.route ||
    item.subKind === 'leave' ||
    (item.subKind === 'holiday' && !!onOpenHoliday) ||
    (item.subKind === 'event' && !!onOpenEvent);
  /** Asks first: a removal cannot be taken back from here. */
  const ask = (item: CalendarItem, label: string, run: (onError: () => void) => void) => () =>
    void confirm({
      title: item.title,
      body: labels[item.subKind],
      confirmLabel: label,
      tone: 'danger',
    }).then((yes) => {
      if (yes) run(() => void notify({ title: t.company.couldNotSave, tone: 'danger' }));
    });
  const optionsFor = (item: CalendarItem): OverflowMenuItem[] => {
    const options: OverflowMenuItem[] = [];
    if (item.subKind === 'leave' && item.ref && 'status' in item.ref) {
      const leave = item.ref;
      if (leave.status === 'pending' && leave.memberId === access.meId)
        options.push({
          icon: 'close-circle-outline',
          label: t.calendar.withdraw,
          tone: 'danger',
          onPress: ask(item, t.calendar.withdraw, (onError) =>
            removeLeave.mutate({ id: leave.id }, { onError }),
          ),
        });
      else if (access.canDecide(leave))
        options.push({
          icon: 'trash-outline',
          label: t.calendar.remove,
          tone: 'danger',
          onPress: ask(item, t.calendar.remove, (onError) =>
            removeLeave.mutate({ id: leave.id }, { onError }),
          ),
        });
    }
    if (item.subKind === 'holiday' && access.isOwner && item.ref && 'startDay' in item.ref)
      options.push({
        icon: 'trash-outline',
        label: t.calendar.remove,
        tone: 'danger',
        onPress: ask(item, t.calendar.remove, (onError) =>
          removeHoliday.mutate({ id: item.ref!.id }, { onError }),
        ),
      });
    if (item.subKind === 'event' && access.isOwner && item.ref && 'people' in item.ref)
      options.push({
        icon: 'trash-outline',
        label: t.calendar.remove,
        tone: 'danger',
        onPress: ask(item, t.calendar.remove, (onError) =>
          removeEvent.mutate({ id: item.ref!.id }, { onError }),
        ),
      });
    return options;
  };
  const labels: Record<string, string> = {
    holiday: t.calendar.kindHoliday,
    leave: t.calendar.kindLeave,
    wage: t.calendar.kindWage,
    vendor_bill: t.calendar.kindVendorBill,
    customer_bill: t.calendar.kindCustomerBill,
    advance: t.calendar.kindAdvance,
    recurring: t.calendar.kindWage,
    task: t.calendar.kindTask,
    event: t.calendar.kindEvent,
    birthday: t.calendar.kindBirthday,
    anniversary: t.calendar.kindAnniversary,
  };
  return (
    <StandardCard style={{ gap: theme.spacing.sm }}>
      <SectionHeader
        title={title}
        trailing={
          onAdd ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.calendar.add}
              onPress={onAdd}
              hitSlop={8}
              style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}
            >
              <Text variant="body" tone="brand" style={{ fontWeight: '600' }}>
                {t.calendar.add}
              </Text>
              <View
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  backgroundColor: theme.color.brandSoft,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Ionicons name="add" size={20} color={theme.color.brand} />
              </View>
            </Pressable>
          ) : undefined
        }
      />
      {visible.length === 0 ? (
        <Text tone="muted">{t.calendar.nothingPlanned}</Text>
      ) : (
        visible.map((item, index) => {
          const person = item.memberId
            ? company.members.find((member) => member.id === item.memberId)
            : undefined;
          const subtitle = [
            labels[item.subKind],
            item.time ? clockText(item.time, locale) : null,
            person ? displayName(person) : null,
            item.status === 'pending'
              ? t.calendar.statusPending
              : item.status === 'approved'
                ? t.calendar.statusApproved
                : null,
          ]
            .filter(Boolean)
            .join(' · ');
          const amount =
            item.amountMinor != null && item.currency
              ? format({ minor: item.amountMinor, currency: item.currency }, { locale })
              : undefined;
          const options = optionsFor(item);
          return (
            <View key={item.id}>
              <ListRow
                title={item.title}
                subtitle={subtitle}
                leading={
                  <View
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 18,
                      backgroundColor: theme.color.brandSoft,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Ionicons name={icon(item.subKind)} size={18} color={theme.color.brand} />
                  </View>
                }
                amount={amount}
                onPress={canOpen(item) ? () => open(item) : undefined}
                divider={index < visible.length - 1}
                trailing={
                  item.overdue || options.length > 0 ? (
                    <>
                      {item.overdue ? (
                        <Text variant="micro" tone="negative">
                          {t.calendar.overdue}
                        </Text>
                      ) : null}
                      {options.length > 0 ? (
                        <RowMenu
                          label={`${t.company.moreOptions}: ${item.title}`}
                          items={options}
                        />
                      ) : null}
                    </>
                  ) : undefined
                }
              />
            </View>
          );
        })
      )}
    </StandardCard>
  );
}
