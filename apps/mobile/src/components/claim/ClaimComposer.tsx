/**
 * One screen to make an expense claim PDF: pick a date range or tap entries from any dates, name it
 * if you like, press Make claim. Personal "Work claims" and a company's employee entries both use
 * it; each hands over its own candidates, where bill photos come from and who may change the layout.
 */

import { useEffect, useMemo, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Pressable, ScrollView, TextInput, View } from 'react-native';

import { format, money, weekStartForRegion, type CurrencyCode } from '@waves/core';
import {
  Button,
  IconButton,
  Screen,
  Text,
  Toggle,
  iconSize,
  isRtlLayout,
  useTheme,
} from '@waves/ui';

import { LocationPickerSheet } from '@/components/LocationPickerSheet';
import { OverflowMenu } from '@/components/OverflowMenu';
import { DatePickerBlock } from '@/components/personal/DatePickerBlock';
import {
  Checkbox,
  EmptyCard,
  ListCard,
  ListItem,
  ListPill,
  PillButton,
  PlainHeader,
  SectionHeader,
  SegmentedPills,
} from '@/components/standard';
import { groupPhotoUrl } from '@/data/api';
import { todayIso } from '@/data/personal';
import { deviceCountry, plural, useStrings } from '@/i18n';
import { buildClaim, type ClaimLine } from '@/lib/claim/claim';
import { canMakeClaimPdf } from '@/lib/claim/claimGate';
import { claimToHtml, type ClaimLabels } from '@/lib/claim/claimHtml';
import { claimPhotoSources } from '@/lib/claim/claimPhotos';
import { claimFileName, claimRange, type ClaimRangeKind } from '@/lib/claim/claimRange';
import {
  availableClaimTemplates,
  resolveClaimTemplate,
  type ClaimTemplateId,
} from '@/lib/claim/claimTemplates';
import { printClaim, shareClaimPdf } from '@/lib/claim/shareClaimPdf';
import { friendlyError } from '@/lib/errors';
import { showDate } from '@/lib/expenseDay';
import { pickLogo } from '@/lib/image';
import { coordLabel } from '@/lib/location';
import { router } from '@/lib/navigation';
import { useBottomClearance } from '@/lib/clearance';
import { useOverflowAnchor } from '@/lib/useOverflowAnchor';
import { useToast } from '@/lib/toast';

/** One entry that can go on a claim, in the shape both spaces share. */
export interface ClaimCandidate {
  readonly id: string;
  /** YYYY-MM-DD */
  readonly date: string;
  readonly capturedAt: string | null;
  readonly description: string;
  readonly category: string;
  readonly place: string | null;
  readonly amount: bigint;
  readonly currency: CurrencyCode;
  /** Refs the screen's `photoUris` turns into image uris. */
  readonly photoRefs: readonly string[];
  /** Marked as a work claim (Personal); the "Work claims only" switch filters on it. */
  readonly work?: boolean;
}

interface Prefs {
  employer: string;
  template: ClaimTemplateId;
  logo: string | null;
}

const slot = (key: string): string => `waves.claim_prefs.${key}`;

export function ClaimComposer({
  prefsKey,
  claimant,
  candidates,
  workFilter = false,
  companyTemplate = null,
  companyLogoPath = null,
  photoUris,
  onAddPlace,
}: {
  /** Remembers the employer, layout and logo per place: `personal` or `company:<id>`. */
  prefsKey: string;
  claimant: string;
  candidates: readonly ClaimCandidate[];
  /** Personal: show the "Work claims only" switch (on by default). */
  workFilter?: boolean;
  /** The company's layout; set means the employee cannot change it. */
  companyTemplate?: string | null;
  /** The company's logo (a group photo path); set means the employee cannot change it. */
  companyLogoPath?: string | null;
  /** Image uris for an entry's photo refs (a phone file, or a short-lived link). */
  photoUris: (refs: readonly string[]) => Promise<string[]>;
  /** Save a place on the entry (Personal) or keep it for this claim only (company). */
  onAddPlace: (id: string, name: string) => void;
}) {
  const theme = useTheme();
  const clearance = useBottomClearance();
  const toast = useToast();
  const { t, locale } = useStrings();
  const c = t.claim;

  const [prefs, setPrefs] = useState<Prefs>({ employer: '', template: 'classic', logo: null });
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    void AsyncStorage.getItem(slot(prefsKey))
      .then((raw) => {
        if (raw) setPrefs((p) => ({ ...p, ...(JSON.parse(raw) as Partial<Prefs>) }));
      })
      .catch(() => undefined)
      .finally(() => setLoaded(true));
  }, [prefsKey]);
  const savePrefs = (patch: Partial<Prefs>): void => {
    setPrefs((p) => {
      const next = { ...p, ...patch };
      void AsyncStorage.setItem(slot(prefsKey), JSON.stringify(next)).catch(() => undefined);
      return next;
    });
  };

  const [today] = useState(() => todayIso());
  const [workOnly, setWorkOnly] = useState(true);
  const shown = useMemo(
    () =>
      [...candidates]
        .filter((x) => !workFilter || !workOnly || x.work === true)
        .sort(
          (a, b) =>
            b.date.localeCompare(a.date) || (b.capturedAt ?? '').localeCompare(a.capturedAt ?? ''),
        ),
    [candidates, workFilter, workOnly],
  );

  // Picking a range ticks every entry in it; tapping a row then adds or drops one, from any date.
  const [range, setRange] = useState<ClaimRangeKind | 'custom' | null>(null);
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [dateField, setDateField] = useState<'from' | 'to' | null>(null);
  const tick = (a: string, b: string): void =>
    setPicked(new Set(shown.filter((x) => x.date >= a && x.date <= b).map((x) => x.id)));
  const pickRange = (kind: ClaimRangeKind | 'custom'): void => {
    setRange(kind);
    if (kind === 'custom') return tick(from, to);
    const r = claimRange(kind, today, weekStartForRegion(deviceCountry()));
    // "All" keeps the pills on the dates the entries span, never year 0.
    const first = shown[shown.length - 1]?.date ?? today;
    setFrom(kind === 'all' ? first : r.from);
    setTo(kind === 'all' ? today : r.to);
    tick(r.from, r.to);
  };
  const toggle = (id: string): void =>
    setPicked((cur) => {
      const next = new Set(cur);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const chosen = shown.filter((x) => picked.has(x.id));

  const [name, setName] = useState('');
  const [photos, setPhotos] = useState(true);
  const [busy, setBusy] = useState(false);
  const [places, setPlaces] = useState<Readonly<Record<string, string>>>({});
  const [placeFor, setPlaceFor] = useState<string | null>(null);
  const menu = useOverflowAnchor();
  const [menuOpen, setMenuOpen] = useState(false);

  const template = resolveClaimTemplate({ companyDefault: companyTemplate, mine: prefs.template });
  const placeOf = (x: ClaimCandidate): string | null => places[x.id] ?? x.place;

  const labels = (): ClaimLabels => ({
    ...c.pdf,
    date2: c.pdf.signedOn,
    photoCount: (n) => plural(locale, n, c.pdf.photoCount).replace('{n}', String(n)),
  });

  const make = async (mode: 'share' | 'print'): Promise<void> => {
    if (busy || chosen.length === 0 || !canMakeClaimPdf()) return;
    setBusy(true);
    try {
      const lines: ClaimLine[] = [];
      for (const x of chosen) {
        lines.push({
          id: x.id,
          date: x.date,
          capturedAt: x.capturedAt,
          description: x.description,
          category: x.category,
          place: placeOf(x),
          amount: x.amount,
          currency: x.currency,
          photos: photos ? await claimPhotoSources(await photoUris(x.photoRefs)) : [],
        });
      }
      let logo = prefs.logo;
      if (companyLogoPath) {
        const url = await groupPhotoUrl(companyLogoPath).catch(() => null);
        logo = url ? ((await claimPhotoSources([url]))[0] ?? null) : null;
      }
      const claim = buildClaim({
        claimant,
        employer: prefs.employer,
        name,
        lines,
        generatedOn: today,
      });
      const html = claimToHtml(claim, labels(), {
        locale,
        dir: isRtlLayout() ? 'rtl' : 'ltr',
        includePhotos: photos,
        template,
        logo,
      });
      const ok =
        mode === 'print'
          ? await printClaim(html)
          : await shareClaimPdf(
              html,
              claimFileName(
                c.fileName,
                claim.header.name,
                claim.header.periodStart,
                claim.header.periodEnd,
              ),
              c.title,
            );
      if (!ok) toast.show(t.groupExport.updateNeeded, 'negative');
    } catch (caught) {
      toast.show(friendlyError(caught, c.failed, 'claim.make'), 'negative');
    } finally {
      setBusy(false);
    }
  };

  const addLogo = async (): Promise<void> => {
    try {
      const image = await pickLogo();
      if (image) savePrefs({ logo: `data:${image.mimeType};base64,${image.base64}` });
    } catch (caught) {
      toast.show(friendlyError(caught, c.failed, 'claim.logo'), 'negative');
    }
  };

  const optionLabel = (id: ClaimTemplateId): string =>
    id === 'classic' ? c.templateClassic : id === 'compact' ? c.templateCompact : c.templateModern;
  const field = {
    minHeight: 44,
    paddingHorizontal: theme.spacing.md,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.color.border,
    backgroundColor: theme.color.surface,
    color: theme.color.text,
    fontSize: 16,
  } as const;
  const gap = theme.spacing.md;

  return (
    <Screen edges={[]}>
      <PlainHeader
        title={c.title}
        onBack={() => router.back()}
        trailing={
          <IconButton
            label={c.print}
            buttonRef={menu.ref}
            onPress={() => menu.open(() => setMenuOpen(true))}
          >
            <Ionicons name="ellipsis-vertical" size={iconSize.md} color={theme.color.textMuted} />
          </IconButton>
        }
      />
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.lg,
          paddingBottom: clearance + 88,
          gap,
        }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Text variant="caption" tone="muted">
          {c.hint}
        </Text>
        <SegmentedPills
          options={[
            { value: 'today', label: c.periodToday },
            { value: 'week', label: c.periodWeek },
            { value: 'month', label: c.periodMonth },
            { value: 'all', label: c.periodAll },
          ]}
          value={range ?? 'custom'}
          onChange={pickRange}
        />
        <View style={{ flexDirection: 'row', gap: theme.spacing.sm, alignItems: 'center' }}>
          <PillButton
            label={`${c.from} ${showDate(from, locale)}`}
            onPress={() => setDateField('from')}
          />
          <PillButton
            label={`${c.to} ${showDate(to, locale)}`}
            onPress={() => setDateField('to')}
          />
        </View>
        <DatePickerBlock
          open={dateField !== null}
          value={dateField === 'to' ? to : from}
          onChange={(iso) => {
            const a = dateField === 'to' ? from : iso;
            const b = dateField === 'to' ? iso : to;
            if (dateField === 'to') setTo(iso);
            else setFrom(iso);
            setRange('custom');
            tick(a, b);
          }}
          onClose={() => setDateField(null)}
        />

        {workFilter ? (
          <View
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
          >
            <Text variant="body" style={{ flex: 1 }}>
              {c.workOnly}
            </Text>
            <Toggle value={workOnly} onValueChange={setWorkOnly} accessibilityLabel={c.workOnly} />
          </View>
        ) : null}

        <SectionHeader title={c.expenses} />
        {shown.length === 0 ? (
          <EmptyCard icon="briefcase-outline" title={c.emptyTitle} helper={c.emptyBody} />
        ) : (
          <ListCard>
            {shown.map((x, index) => {
              const on = picked.has(x.id);
              const place = placeOf(x);
              return (
                <ListItem
                  key={x.id}
                  divider={index > 0}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  leading={<Checkbox checked={on} />}
                  title={x.description || x.category}
                  subtitle={[
                    showDate(x.date, locale),
                    place ?? '',
                    x.photoRefs.length ? '' : c.noBill,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  amount={fmt(x, locale)}
                  trailing={
                    on && !place ? (
                      <ListPill label={c.addPlace} onPress={() => setPlaceFor(x.id)} />
                    ) : undefined
                  }
                  onPress={() => toggle(x.id)}
                />
              );
            })}
          </ListCard>
        )}

        <View style={{ gap: theme.spacing.sm }}>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder={c.namePlaceholder}
            placeholderTextColor={theme.color.textFaint}
            accessibilityLabel={c.name}
            maxLength={80}
            style={field}
          />
          <TextInput
            value={prefs.employer}
            onChangeText={(employer) => savePrefs({ employer })}
            placeholder={c.employerPlaceholder}
            placeholderTextColor={theme.color.textFaint}
            accessibilityLabel={c.employer}
            maxLength={80}
            style={field}
            editable={loaded}
          />
        </View>

        <View style={{ gap: theme.spacing.sm }}>
          {companyTemplate ? null : (
            <SegmentedPills
              options={availableClaimTemplates().map((id) => ({
                value: id,
                label: optionLabel(id),
              }))}
              value={prefs.template}
              onChange={(next) => savePrefs({ template: next })}
            />
          )}
          {!prefsKey.startsWith('personal') ? null : (
            <Pressable
              accessibilityRole="button"
              onPress={prefs.logo ? () => savePrefs({ logo: null }) : () => void addLogo()}
              style={{ minHeight: 40, justifyContent: 'center' }}
            >
              <Text variant="body" style={{ color: theme.color.brand, fontWeight: '600' }}>
                {prefs.logo ? c.removeLogo : c.addLogo}
              </Text>
            </Pressable>
          )}
        </View>

        <View
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
        >
          <Text variant="body" style={{ flex: 1 }}>
            {c.photos}
          </Text>
          <Toggle value={photos} onValueChange={setPhotos} accessibilityLabel={c.photos} />
        </View>
      </ScrollView>

      <View
        style={{
          position: 'absolute',
          start: 0,
          end: 0,
          bottom: 0,
          padding: theme.spacing.lg,
          paddingBottom: theme.spacing.lg + 8,
          backgroundColor: theme.color.bg,
          gap: theme.spacing.xs,
        }}
      >
        <Button
          label={
            chosen.length > 0
              ? `${c.makePdf} · ${plural(locale, chosen.length, c.selected).replace('{n}', String(chosen.length))}`
              : c.makePdf
          }
          fullWidth
          disabled={busy || chosen.length === 0}
          onPress={() => void make('share')}
        />
      </View>

      <OverflowMenu
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        anchor={menu.anchor}
        items={[
          {
            icon: 'print-outline',
            label: c.print,
            disabled: chosen.length === 0,
            onPress: () => void make('print'),
          },
        ]}
      />
      <LocationPickerSheet
        visible={placeFor !== null}
        initial={null}
        onClose={() => setPlaceFor(null)}
        onConfirm={(loc) => {
          const id = placeFor;
          setPlaceFor(null);
          if (!id) return;
          const text = loc.name?.trim() || coordLabel(loc);
          setPlaces((cur) => ({ ...cur, [id]: text }));
          onAddPlace(id, text);
        }}
      />
    </Screen>
  );
}

function fmt(x: ClaimCandidate, locale: string): string {
  return format(money(x.amount, x.currency), { locale, trimZeros: true });
}
