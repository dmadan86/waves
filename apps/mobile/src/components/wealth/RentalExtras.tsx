/** Documents (kept on this phone only) and extra details for one rental property. */

import { useCallback, useEffect, useState } from 'react';
import DateTimePicker from '@/components/standard/DatePicker';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as DocumentPicker from 'expo-document-picker';
import { randomUUID } from 'expo-crypto';
import * as FileSystem from 'expo-file-system';
import { Image } from 'expo-image';
import { Linking, Platform, Pressable, ScrollView, View } from 'react-native';
import Animated, {
  FadeOut,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
  type EntryExitAnimationFunction,
} from 'react-native-reanimated';

import {
  byCodeUnit,
  tenancyContacts,
  type PersonalProperty,
  type PersonalTenancy,
} from '@waves/core';
import { Button, iconSize, isRtlLayout, Row, Sheet, Text, useTheme } from '@waves/ui';

import { useAttempt } from '@/lib/useAttempt';
import { useRowAnchors } from '@/lib/useOverflowAnchor';
import { OverflowMenu } from '@/components/OverflowMenu';
import { SectionHeader, StandardCard } from '@/components/standard';
import {
  ContactsSheet,
  CustomFieldsSheet,
  MaintenanceSheet,
  MultilineSheet,
  OccupantsSheet,
} from '@/components/wealth/DetailsEditors';
import { RenameSheet, useWealthMoney } from '@/components/wealth/parts';
import { localIsoDate } from '@/data/personal';
import { useWealthWrites } from '@/data/personalWealth';
import { useStrings } from '@/i18n';
import { EASE_OUT, PressableScale, SPRING_SETTLE } from '@/lib/anim';
import { docTileWidth, staggerDelay } from '@/lib/motionMath';
import { useDialog } from '@/lib/dialog';
import { useReducedMotion } from '@/lib/reducedMotion';
import { attachRentalDocs } from '@/lib/rentalExtrasBehavior';
import { dateFrom, showDate } from '@/lib/expenseDay';
import { pickReceiptImage, pickReceiptPhoto } from '@/lib/image';
import { scanDocument, scannerAvailable } from '@/lib/scanner';
import { usePreventCapture } from '@/lib/secretScreen';
import {
  attachDoc,
  deleteLocalDoc,
  localDocUri,
  openLocalDoc,
  readIndex,
  renameLocalSlot,
} from '@/lib/propertyDocs';
import {
  docMime,
  docsOf,
  formatSize,
  newSlotId,
  slotCount,
  slotsOf,
  type DocSlot,
  type LocalDoc,
} from '@/lib/propertyDocsPure';
import type { IconName } from '@/lib/wizardIcons';
import { dateTimeFormat } from '@/lib/dateTimeFormat';

/** Digits (and a leading +) only, so a pasted "98765 43210" still dials. */
export const dialable = (phone: string): string => phone.replace(/(?!^\+)[^\d]/g, '');

function Line({
  icon,
  label,
  value,
  onPress,
  trailing,
  last,
  block,
  lines,
}: {
  icon: IconName;
  label: string;
  value: string;
  onPress?: () => void;
  trailing?: React.ReactNode;
  last?: boolean;
  /** Label above, value below: for text that runs over several lines. */
  block?: boolean;
  lines?: number;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const empty = value === t.wealth.notAdded;
  const valueStyle = { fontWeight: empty ? '400' : '600' } as const;
  return (
    <Pressable
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${label} ${value}`}
      onPress={onPress}
      style={{
        flexDirection: block ? 'column' : 'row',
        alignItems: block ? 'stretch' : 'center',
        gap: block ? theme.spacing.xs : theme.spacing.md,
        paddingBottom: last ? 0 : theme.spacing.md,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: theme.color.border,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.md }}>
        <Ionicons name={icon} size={iconSize.md} color={theme.color.textMuted} />
        <Text variant="caption" tone="muted" style={block ? { flex: 1 } : undefined}>
          {label}
        </Text>
        {block ? trailing : null}
      </View>
      <Text
        variant="body"
        tone={empty ? 'muted' : undefined}
        numberOfLines={lines ?? 2}
        style={
          block
            ? { ...valueStyle, paddingStart: iconSize.md + theme.spacing.md }
            : { ...valueStyle, flex: 1, textAlign: isRtlLayout() ? 'left' : 'right' }
        }
      >
        {value}
      </Text>
      {block ? null : trailing}
    </Pressable>
  );
}

type Field = 'address' | 'note' | 'contacts' | 'occupants' | 'maintenance' | 'custom';

export function DetailsCard({
  prop,
  tenancy,
  groupId,
  readOnly = false,
}: {
  prop: PersonalProperty;
  tenancy: PersonalTenancy | null;
  groupId?: string;
  /** A former couple's copy: values show, nothing edits. */
  readOnly?: boolean;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const w = t.wealth;
  const fmt = useWealthMoney();
  const writes = useWealthWrites(groupId);
  const attempt = useAttempt('rentals.write');
  const [field, setField] = useState<Field | null>(null);
  const [picking, setPicking] = useState<'start' | 'end' | null>(null);
  const [noteOpen, setNoteOpen] = useState(false);
  const none = w.notAdded;
  const contacts = tenancy ? tenancyContacts(tenancy) : [];
  const custom = prop.customFields ?? [];
  const freq = prop.maintenanceFrequency ?? 'monthly';
  const note = prop.note ?? '';
  const noteLong = note.length > 120 || note.split('\n').length > 3;
  const open = (url: string): void => void Linking.openURL(url).catch(() => {});
  const edit = (f: Field) => (readOnly ? undefined : () => setField(f));

  return (
    <View style={{ gap: theme.spacing.sm }}>
      <SectionHeader title={w.detailsTitle} />
      <StandardCard style={{ gap: theme.spacing.md }}>
        {tenancy && contacts.length === 0 ? (
          <Line
            icon="call-outline"
            label={w.contactsTitle}
            value={none}
            onPress={edit('contacts')}
          />
        ) : null}
        {contacts.map((c) => {
          const dial = dialable(c.phone);
          return (
            <Line
              key={`${c.label}|${c.phone}`}
              icon="call-outline"
              label={c.label || w.contactsTitle}
              value={c.phone}
              onPress={edit('contacts')}
              trailing={
                dial ? (
                  <Row style={{ gap: theme.spacing.sm }}>
                    {(
                      [
                        ['call-outline', w.callTenant, `tel:${dial}`],
                        [
                          'logo-whatsapp',
                          w.whatsappTenant,
                          `https://wa.me/${dial.replace('+', '')}`,
                        ],
                      ] as const
                    ).map(([icon, label, url]) => (
                      <Pressable
                        hitSlop={2}
                        key={label}
                        accessibilityRole="button"
                        accessibilityLabel={`${label} ${c.label} ${c.phone}`}
                        onPress={() => open(url)}
                        style={{
                          width: 40,
                          height: 40,
                          alignItems: 'center',
                          justifyContent: 'center',
                          borderRadius: theme.radius.lg,
                          backgroundColor: theme.color.brandSoft,
                        }}
                      >
                        <Ionicons name={icon} size={iconSize.md} color={theme.color.brand} />
                      </Pressable>
                    ))}
                  </Row>
                ) : undefined
              }
            />
          );
        })}
        <Line
          icon="location-outline"
          label={w.addressLabel}
          value={prop.address ?? none}
          onPress={edit('address')}
          block
          lines={3}
        />
        {tenancy ? (
          <>
            <Line
              icon="calendar-outline"
              label={w.agreementStart}
              value={tenancy.startDate ? showDate(tenancy.startDate, locale) : none}
              onPress={readOnly ? undefined : () => setPicking('start')}
            />
            <Line
              icon="calendar-number-outline"
              label={w.agreementEnd}
              value={tenancy.endDate ? showDate(tenancy.endDate, locale) : w.openEnded}
              onPress={readOnly ? undefined : () => setPicking('end')}
              trailing={
                tenancy.endDate && !readOnly ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={w.openEnded}
                    hitSlop={10}
                    onPress={() => attempt(writes.saveTenancy({ ...tenancy, endDate: null }))}
                  >
                    <Ionicons
                      name="close-circle-outline"
                      size={iconSize.md}
                      color={theme.color.textMuted}
                    />
                  </Pressable>
                ) : undefined
              }
            />
            <Line
              icon="people-outline"
              label={w.occupantsLabel}
              value={tenancy.occupants == null ? none : String(tenancy.occupants)}
              onPress={edit('occupants')}
            />
          </>
        ) : null}
        <Line
          icon="construct-outline"
          label={w.maintenanceLabel}
          value={
            prop.maintenance
              ? `${fmt(prop.maintenance, prop.currency)}${w.maintenancePer[freq]}`
              : none
          }
          onPress={edit('maintenance')}
        />
        {custom.map((c, i) => (
          <Line
            key={`${i}|${c.key}`}
            icon="list-outline"
            label={c.key}
            value={c.value}
            onPress={edit('custom')}
            block
            lines={3}
          />
        ))}
        {custom.length === 0 ? (
          <Line icon="list-outline" label={w.customTitle} value={none} onPress={edit('custom')} />
        ) : null}
        <Line
          icon="reader-outline"
          label={w.notesLabel}
          value={note || none}
          onPress={edit('note')}
          block
          lines={noteOpen ? 1000 : 3}
          trailing={
            noteLong ? (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: noteOpen }}
                accessibilityLabel={`${w.notesLabel} ${noteOpen ? w.showLess : w.showMore}`}
                hitSlop={10}
                onPress={() => setNoteOpen((o) => !o)}
              >
                <Text variant="caption" style={{ color: theme.color.brand, fontWeight: '700' }}>
                  {noteOpen ? w.showLess : w.showMore}
                </Text>
              </Pressable>
            ) : undefined
          }
          last
        />
      </StandardCard>
      {picking && tenancy ? (
        <DateTimePicker
          value={dateFrom(
            (picking === 'start' ? tenancy.startDate : tenancy.endDate) || localIsoDate(new Date()),
          )}
          mode="date"
          onChange={(event, picked) => {
            if (Platform.OS !== 'ios') setPicking(null);
            if (event.type !== 'set' || !picked) return;
            const iso = localIsoDate(picked);
            attempt(
              writes.saveTenancy(
                picking === 'start' ? { ...tenancy, startDate: iso } : { ...tenancy, endDate: iso },
              ),
            );
          }}
        />
      ) : null}
      {field === 'address' || field === 'note' ? (
        <MultilineSheet
          title={field === 'address' ? w.addressLabel : w.notesLabel}
          initial={field === 'address' ? (prop.address ?? '') : note}
          dictate={field === 'note'}
          onSave={(v) => {
            attempt(
              writes.saveProperty({
                ...prop,
                [field === 'address' ? 'address' : 'note']: v || null,
              }),
            );
            setField(null);
          }}
          onClose={() => setField(null)}
        />
      ) : null}
      {field === 'contacts' && tenancy ? (
        <ContactsSheet
          initial={contacts}
          onSave={(list) => {
            attempt(
              writes.saveTenancy({
                ...tenancy,
                contacts: list,
                tenantPhone: list[0]?.phone ?? null,
              }),
            );
            setField(null);
          }}
          onClose={() => setField(null)}
        />
      ) : null}
      {field === 'occupants' && tenancy ? (
        <OccupantsSheet
          initial={tenancy.occupants ?? null}
          onSave={(n) => {
            attempt(writes.saveTenancy({ ...tenancy, occupants: n }));
            setField(null);
          }}
          onClose={() => setField(null)}
        />
      ) : null}
      {field === 'maintenance' ? (
        <MaintenanceSheet
          currency={prop.currency}
          amount={prop.maintenance ?? 0n}
          frequency={freq}
          onSave={(amount, f) => {
            attempt(writes.saveProperty({ ...prop, maintenance: amount, maintenanceFrequency: f }));
            setField(null);
          }}
          onClose={() => setField(null)}
        />
      ) : null}
      {field === 'custom' ? (
        <CustomFieldsSheet
          initial={custom}
          onSave={(list) => {
            attempt(writes.saveProperty({ ...prop, customFields: list }));
            setField(null);
          }}
          onClose={() => setField(null)}
        />
      ) : null}
    </View>
  );
}

type Target = { id: string; label?: string; replace?: readonly LocalDoc[] };
type Src = { uri: string; name: string; mime: string; size: number };

const SLOT_KEY = {
  agreement: 'docSlotAgreement',
  tenant_id: 'docSlotTenantId',
  move_in: 'docSlotMoveIn',
  police: 'docSlotPolice',
} as const;
const isImage = (d: LocalDoc): boolean => d.mime.startsWith('image/');
const GAP = 8;

const tileEntering: EntryExitAnimationFunction = () => {
  'worklet';
  return {
    initialValues: { opacity: 0, transform: [{ scale: 0.96 }] },
    animations: {
      opacity: withTiming(1, { duration: 180 }),
      transform: [{ scale: withSpring(1, SPRING_SETTLE) }],
    },
  };
};

const firstLoadTileEntering = (index: number, direction: number): EntryExitAnimationFunction => {
  // staggerDelay is plain JS, so it is resolved here, not inside the UI-thread worklet.
  const delay = staggerDelay(index);
  return () => {
    'worklet';
    return {
      initialValues: { opacity: 0, transform: [{ translateX: 12 * direction }] },
      animations: {
        opacity: withDelay(delay, withTiming(1, { duration: 180 })),
        transform: [{ translateX: withDelay(delay, withTiming(0, { duration: 220 })) }],
      },
    };
  };
};

/** Labelled slots for a rental's papers. Files never leave the phone and are never read. */
export function DocumentsCard({
  propertyId,
  region,
  groupId,
  slotNames,
  readOnly = false,
}: {
  /** The owner's id: a property, vehicle or licence. */
  propertyId: string;
  region: string;
  groupId?: string;
  /** Fixed slots (id -> name) for owners other than a rental. */
  slotNames?: Readonly<Record<string, string>>;
  /** A former couple's copy: documents open, nothing adds or changes. */
  readOnly?: boolean;
}) {
  const theme = useTheme();
  const reduce = useReducedMotion();
  const { t, locale } = useStrings();
  const w = t.wealth;
  const { choose, confirm, notify } = useDialog();
  const [docs, setDocs] = useState<readonly LocalDoc[]>([]);
  const [busy, setBusy] = useState(false);
  const [width, setWidth] = useState(0);
  const [menu, setMenu] = useState<DocSlot | null>(null);
  const anchors = useRowAnchors<string>();
  const [renaming, setRenaming] = useState<DocSlot | null>(null);
  const [naming, setNaming] = useState(false);
  const [viewing, setViewing] = useState<string | null>(null);
  // Tenant ID copies and agreements: no screenshots or recordings while the viewer is open.
  usePreventCapture('rental-docs', viewing !== null);
  const [loaded, setLoaded] = useState(false);
  const [seenIds, setSeenIds] = useState<Set<string> | null>(null);
  const [didEnterInitialTiles, setDidEnterInitialTiles] = useState(false);
  const dim = useSharedValue(1);
  useEffect(() => {
    dim.set(withTiming(busy ? 0.6 : 1, { duration: busy ? 120 : 160, easing: EASE_OUT }));
  }, [busy, dim]);
  const dimStyle = useAnimatedStyle(() => ({ opacity: dim.get() }));

  const reload = useCallback(async () => {
    setDocs(docsOf(await readIndex(), propertyId));
    setLoaded(true);
  }, [propertyId]);
  useEffect(() => {
    let live = true;
    void readIndex().then((i) => {
      if (live) {
        setDocs(docsOf(i, propertyId));
        setLoaded(true);
      }
    });
    return () => {
      live = false;
    };
  }, [propertyId]);

  const slots = slotsOf(docs, region, slotNames ? Object.keys(slotNames) : undefined);
  const filledIds = new Set(slots.filter((s) => s.docs.length > 0).map((s) => s.id));
  const filledIdKey = [...filledIds].sort(byCodeUnit).join('\u0000');
  const newFilledIds = new Set(seenIds ? [...filledIds].filter((id) => !seenIds.has(id)) : []);
  useEffect(() => {
    if (!loaded) return;
    const frame = requestAnimationFrame(() => {
      const currentIds = new Set(filledIdKey ? filledIdKey.split('\u0000') : []);
      setSeenIds((previous) => {
        if (
          previous &&
          previous.size === currentIds.size &&
          [...currentIds].every((id) => previous.has(id))
        )
          return previous;
        return currentIds;
      });
      setDidEnterInitialTiles(true);
    });
    return () => cancelAnimationFrame(frame);
  }, [loaded, filledIdKey]);
  const { filled, total } = slotCount(slots);
  const nameOf = (s: DocSlot): string =>
    s.builtin
      ? (slotNames?.[s.id] ?? w[SLOT_KEY[s.id as keyof typeof SLOT_KEY]])
      : (s.label ?? w.docSlotOther);
  const dateOf = (ms: number): string =>
    dateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(new Date(ms));
  const kindOf = (s: DocSlot): string => {
    const n = s.docs.length;
    if (n === 1) return isImage(s.docs[0]!) ? w.docPhotoOne : w.docPdf;
    return (s.docs.every(isImage) ? w.docPhotos : w.docFiles).replace('{n}', String(n));
  };
  const addedOf = (s: DocSlot): string => {
    const ms = Math.max(0, ...s.docs.map((d) => d.added ?? 0));
    return ms ? dateOf(ms) : '';
  };

  const fail = (body: string) => notify({ title: w.documents, body, tone: 'danger' });

  const add = async (target: Target): Promise<void> => {
    if (busy) return;
    const label = target.label ?? w.docSlotOther;
    const way = await choose({
      title: w.attachDoc,
      options: [
        ...(scannerAvailable()
          ? [{ id: 'scan', label: w.docScan, icon: 'scan-outline' as const }]
          : []),
        { id: 'camera', label: t.personalReceipt.camera, icon: 'camera-outline' },
        { id: 'library', label: t.personalReceipt.library, icon: 'images-outline' },
        { id: 'file', label: w.attachFile, icon: 'document-text-outline' },
      ],
    });
    if (!way) return;
    setBusy(true);
    try {
      const stamp = localIsoDate(new Date());
      const photo = (uri: string, n = 1): Src => ({
        uri,
        name: `${label} ${stamp}${n > 1 ? ` ${n}` : ''}.jpg`,
        mime: 'image/jpeg',
        size: new FileSystem.File(uri).size,
      });
      let srcs: Src[] = [];
      if (way === 'file') {
        const picked = await DocumentPicker.getDocumentAsync({
          type: ['application/pdf', 'image/*'],
          copyToCacheDirectory: true,
        });
        const a = picked.canceled ? null : picked.assets[0];
        if (!a) return;
        const mime = docMime(a.name, a.mimeType);
        if (!mime) return void (await fail(w.docBadType));
        srcs = [
          { uri: a.uri, name: a.name, mime, size: a.size ?? new FileSystem.File(a.uri).size },
        ];
      } else if (way === 'scan') {
        const r = await scanDocument(24);
        if (r.kind === 'cancelled') return;
        if (r.kind === 'unavailable') return void (await fail(w.docOpenFailed));
        srcs = r.uris.map((u, i) => photo(u, i + 1));
      } else {
        const p = way === 'camera' ? await pickReceiptPhoto() : await pickReceiptImage();
        if (!p) return;
        srcs = [photo(p.uri)];
      }
      await attachRentalDocs(
        srcs,
        target.replace ?? [],
        (src) => attachDoc(propertyId, src, target),
        (old) => deleteLocalDoc(propertyId, old.id),
        reload,
      );
    } catch {
      await fail(w.docOpenFailed);
    } finally {
      setBusy(false);
    }
  };

  const open = async (d: LocalDoc): Promise<void> => {
    try {
      if (!(await openLocalDoc(propertyId, d))) await fail(w.docOpenFailed);
    } catch {
      await fail(w.docOpenFailed);
    }
  };

  const tap = (s: DocSlot): void => {
    if (s.docs.length === 0) void add({ id: s.id, label: s.label });
    else if (s.docs.length === 1) void open(s.docs[0]!);
    else setViewing(s.id);
  };

  const removeDocs = async (list: readonly LocalDoc[], name: string): Promise<void> => {
    const ok = await confirm({
      title: t.common.delete,
      body: w.docRemoveBody.replace('{n}', String(list.length)).replace('{name}', name),
      confirmLabel: t.common.delete,
      tone: 'danger',
    });
    if (!ok) return;
    for (const d of list) await deleteLocalDoc(propertyId, d.id);
    await reload();
  };

  const tileW = docTileWidth(width, GAP, 96, 160);
  const cardGutter = theme.spacing.md + 2;
  const tileBase = {
    width: '100%' as const,
    minHeight: 176,
    borderRadius: theme.radius.lg,
    overflow: 'hidden' as const,
  };
  const viewingSlot = slots.find((s) => s.id === viewing) ?? null;

  const emptyTile = (name: string, label: string, onPress: () => void) =>
    readOnly ? null : (
      <PressableScale
        pressedScale={0.98}
        accessibilityRole="button"
        accessibilityLabel={label}
        disabled={busy}
        onPress={onPress}
        style={{
          ...tileBase,
          alignItems: 'center',
          justifyContent: 'center',
          gap: theme.spacing.xs,
          padding: theme.spacing.sm,
          borderWidth: 1.5,
          borderStyle: 'dashed',
          borderColor: theme.color.border,
          backgroundColor: theme.color.brandSoft,
        }}
      >
        <Ionicons name="add" size={iconSize.lg} color={theme.color.brand} />
        <Text
          variant="caption"
          numberOfLines={2}
          style={{ fontWeight: '600', textAlign: 'center' }}
        >
          {name}
        </Text>
      </PressableScale>
    );

  return (
    <View style={{ gap: theme.spacing.sm }}>
      <SectionHeader
        title={w.documents}
        trailing={
          <Text variant="caption" tone="muted">
            {w.docOf.replace('{a}', String(filled)).replace('{b}', String(total))}
          </Text>
        }
      />
      <StandardCard style={{ gap: theme.spacing.md }}>
        <Animated.ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          snapToInterval={tileW + GAP}
          decelerationRate="fast"
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          contentContainerStyle={{ gap: GAP, paddingHorizontal: cardGutter }}
          style={[{ marginHorizontal: -cardGutter }, dimStyle]}
        >
          {slots.map((s, index) => {
            const name = nameOf(s);
            const isFilled = s.docs.length > 0;
            const tileKey = `${s.id}-${isFilled ? 'filled' : 'empty'}`;
            const entering = !didEnterInitialTiles
              ? firstLoadTileEntering(index, isRtlLayout() ? -1 : 1)
              : newFilledIds.has(s.id) && !reduce
                ? tileEntering
                : undefined;
            const layout = reduce
              ? undefined
              : LinearTransition.springify().damping(24).stiffness(220);
            if (!isFilled && readOnly) return null;
            if (!isFilled)
              return (
                <Animated.View
                  key={tileKey}
                  layout={layout}
                  entering={loaded && !reduce && !didEnterInitialTiles ? entering : undefined}
                  style={{ width: tileW }}
                >
                  {emptyTile(name, w.docAddTo.replace('{name}', name), () => tap(s))}
                </Animated.View>
              );
            const first = s.docs[0]!;
            const when = addedOf(s);
            return (
              <Animated.View
                key={tileKey}
                layout={layout}
                entering={!reduce ? entering : undefined}
                exiting={FadeOut.duration(150)}
                style={{ width: tileW }}
              >
                <PressableScale
                  pressedScale={0.98}
                  accessibilityRole="button"
                  accessibilityLabel={`${name}, ${kindOf(s)}${when ? `, ${w.docAdded.replace('{date}', when)}` : ''}`}
                  onPress={() => tap(s)}
                  onLongPress={readOnly ? undefined : () => anchors.open(s.id, () => setMenu(s))}
                  style={{
                    ...tileBase,
                    borderWidth: 1,
                    borderColor: theme.color.border,
                    backgroundColor: theme.color.surface,
                  }}
                >
                  <View
                    style={{
                      height: tileW * 0.75,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: theme.color.brandSoft,
                    }}
                  >
                    {isImage(first) ? (
                      <Image
                        source={{ uri: localDocUri(propertyId, first) }}
                        style={{ width: '100%', height: '100%' }}
                        contentFit="cover"
                        accessibilityIgnoresInvertColors
                        transition={180}
                      />
                    ) : (
                      <Ionicons
                        name="document-text-outline"
                        size={iconSize.lg}
                        color={theme.color.brand}
                      />
                    )}
                  </View>
                  <View style={{ padding: theme.spacing.sm }}>
                    <Text variant="caption" numberOfLines={1} style={{ fontWeight: '700' }}>
                      {name}
                    </Text>
                    <Text variant="micro" tone="muted" numberOfLines={1}>
                      {kindOf(s)}
                    </Text>
                    {when ? (
                      <Text variant="micro" tone="muted" numberOfLines={1}>
                        {when}
                      </Text>
                    ) : null}
                  </View>
                  {readOnly ? null : (
                    <Pressable
                      ref={anchors.ref(s.id)}
                      accessibilityRole="button"
                      accessibilityLabel={t.personalHome.toolMore}
                      hitSlop={8}
                      onPress={() => anchors.open(s.id, () => setMenu(s))}
                      style={{
                        position: 'absolute',
                        top: 4,
                        end: 4,
                        width: 28,
                        height: 28,
                        borderRadius: 14,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: theme.color.surface,
                      }}
                    >
                      <Ionicons
                        name="ellipsis-vertical"
                        size={iconSize.sm}
                        color={theme.color.textMuted}
                      />
                    </Pressable>
                  )}
                </PressableScale>
              </Animated.View>
            );
          })}
          {readOnly ? null : (
            <Animated.View
              key="other-add"
              layout={reduce ? undefined : LinearTransition.springify().damping(24).stiffness(220)}
              entering={
                loaded && !reduce && !didEnterInitialTiles
                  ? firstLoadTileEntering(slots.length, isRtlLayout() ? -1 : 1)
                  : undefined
              }
              style={{ width: tileW }}
            >
              {emptyTile(w.docSlotOther, w.docAddTo.replace('{name}', w.docSlotOther), () =>
                setNaming(true),
              )}
            </Animated.View>
          )}
        </Animated.ScrollView>
        <Row style={{ alignItems: 'center', gap: theme.spacing.xs }}>
          <Ionicons name="lock-closed-outline" size={iconSize.sm} color={theme.color.textMuted} />
          <Text variant="micro" tone="muted" style={{ flex: 1 }}>
            {w.docsLocalNote}
          </Text>
        </Row>
      </StandardCard>
      <OverflowMenu
        visible={menu !== null}
        onClose={() => setMenu(null)}
        anchor={anchors.anchor}
        items={
          menu
            ? [
                ...(menu.builtin
                  ? []
                  : [
                      {
                        icon: 'create-outline' as const,
                        label: w.renameDoc,
                        onPress: () => setRenaming(menu),
                      },
                    ]),
                {
                  icon: 'add-outline' as const,
                  label: w.docAddMore,
                  onPress: () => void add({ id: menu.id, label: menu.label }),
                },
                // Files never leave this phone on their own; in a shared space the person
                // can hand one to their partner through the OS share sheet.
                ...(groupId && menu.docs.length > 0
                  ? [
                      {
                        icon: 'share-outline' as const,
                        label: w.sendToPartner,
                        onPress: () => void open(menu.docs[0]!),
                      },
                    ]
                  : []),
                {
                  icon: 'swap-horizontal-outline' as const,
                  label: w.docReplace,
                  onPress: () => void add({ id: menu.id, label: menu.label, replace: menu.docs }),
                },
                {
                  icon: 'trash-outline' as const,
                  label: t.common.delete,
                  tone: 'danger' as const,
                  onPress: () => void removeDocs(menu.docs, nameOf(menu)),
                },
              ]
            : []
        }
      />
      {renaming ? (
        <RenameSheet
          visible
          title={w.renameDoc}
          placeholder={w.docNameHint}
          initial={renaming.label ?? ''}
          onClose={() => setRenaming(null)}
          onSave={(name) => {
            void renameLocalSlot(propertyId, renaming.id, name).then(reload);
            setRenaming(null);
          }}
        />
      ) : null}
      {naming ? (
        <RenameSheet
          visible
          title={w.docNameTitle}
          placeholder={w.docNameHint}
          initial=""
          onClose={() => setNaming(false)}
          onSave={(label) => {
            setNaming(false);
            void add({ id: newSlotId(randomUUID()), label: label.trim() });
          }}
        />
      ) : null}
      {viewingSlot ? (
        <Sheet
          visible
          onClose={() => setViewing(null)}
          title={nameOf(viewingSlot)}
          closeLabel={t.common.close}
        >
          <View style={{ gap: theme.spacing.md }}>
            <ScrollView
              style={{ maxHeight: 320 }}
              contentContainerStyle={{ gap: theme.spacing.sm }}
            >
              {viewingSlot.docs.map((d) => (
                <Row key={d.id} style={{ alignItems: 'center', gap: theme.spacing.md }}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${d.name} ${formatSize(d.size)}`}
                    onPress={() => void open(d)}
                    style={{
                      flex: 1,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: theme.spacing.md,
                    }}
                  >
                    <View
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: theme.radius.sm,
                        overflow: 'hidden',
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: theme.color.brandSoft,
                      }}
                    >
                      {isImage(d) ? (
                        <Image
                          source={{ uri: localDocUri(propertyId, d) }}
                          style={{ width: 44, height: 44 }}
                          contentFit="cover"
                          accessibilityIgnoresInvertColors
                          transition={180}
                        />
                      ) : (
                        <Ionicons
                          name="document-text-outline"
                          size={iconSize.md}
                          color={theme.color.brand}
                        />
                      )}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text variant="body" numberOfLines={1} style={{ fontWeight: '600' }}>
                        {d.name}
                      </Text>
                      <Text variant="micro" tone="muted">
                        {formatSize(d.size)}
                      </Text>
                    </View>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${t.common.delete} ${d.name}`}
                    hitSlop={10}
                    onPress={() => void removeDocs([d], nameOf(viewingSlot))}
                  >
                    <Ionicons
                      name="trash-outline"
                      size={iconSize.md}
                      color={theme.color.textMuted}
                    />
                  </Pressable>
                </Row>
              ))}
            </ScrollView>
            <Button
              fullWidth
              variant="secondary"
              label={w.docAddMore}
              disabled={busy}
              onPress={() => {
                const target = { id: viewingSlot.id, label: viewingSlot.label };
                setViewing(null);
                void add(target);
              }}
            />
          </View>
        </Sheet>
      ) : null}
    </View>
  );
}
