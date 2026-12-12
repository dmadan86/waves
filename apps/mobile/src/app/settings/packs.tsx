/**
 * The shelf: every pack we have published.
 *
 * The app's ten spend categories and fifteen income sources are deliberately
 * general — nothing shaped to one country's instruments or one person's trade.
 * A pack is how somebody gets the words they actually use without those words
 * being shipped to everybody: a landlord's, a freelancer's, a chit fund's.
 *
 * The catalogue is a network read, not a mirrored table. What we publish is not
 * the user's data, and holding a copy would make every visit an offline read of
 * a stale shelf. Offline it is empty and says so; nothing else suffers for it,
 * because the categories somebody has already added are ordinary tags in their
 * own catalog by then.
 */

import { useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { FlashList } from '@shopify/flash-list';
import { Pressable, TextInput, View } from 'react-native';

import {
  Button,
  Card,
  EmptyState,
  iconSize,
  Row,
  Screen,
  Sheet,
  Text,
  useTabBarClearance,
  useTheme,
} from '@waves/ui';

import { SkeletonList } from '@/components/Skeletons';
import { PlainHeader } from '@/components/standard/PlainHeader';
import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { useInstalledPacks, usePacks, useRequestPack, type ShelfPack } from '@/data/packs';
import { plural, useStrings } from '@/i18n';
import { friendlyError } from '@/lib/errors';
import { router } from '@/lib/navigation';

export default function PacksScreen() {
  const theme = useTheme();
  const clearance = useTabBarClearance();
  const [collapseRef, collapse] = useCollapsingTitle();
  const { t, locale } = useStrings();
  const packs = usePacks();
  const installed = useInstalledPacks();
  const [asking, setAsking] = useState(false);

  const installedIds = new Set(installed.map((row) => row.packId));

  return (
    <Screen edges={[]}>
      <PlainHeader title={t.packs.title} collapse={collapse} />

      <FlashList
        ref={collapseRef}
        scrollEventThrottle={16}
        data={packs.data ?? []}
        keyExtractor={(pack) => pack.id}
        extraData={`${locale}|${theme.scheme}|${installedIds.size}`}
        drawDistance={1500}
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.xl,
          paddingBottom: clearance,
        }}
        ListHeaderComponent={
          <>
            <LargeTitle collapse={collapse} title={t.packs.title} />
            <Text
              variant="caption"
              tone="muted"
              align="center"
              style={{ paddingTop: theme.spacing.sm, paddingBottom: theme.spacing.lg }}
            >
              {t.packs.subtitle}
            </Text>
          </>
        }
        ListEmptyComponent={
          packs.isLoading ? (
            <SkeletonList rows={4} />
          ) : (
            <View style={{ paddingTop: theme.spacing.xxxl, gap: theme.spacing.lg }}>
              <EmptyState
                title={packs.isError ? t.loadError : t.packs.empty}
                body={packs.isError ? t.packs.offline : t.packs.emptyBody}
              />
              {packs.isError ? (
                <Button label={t.retry} onPress={() => void packs.refetch()} />
              ) : null}
            </View>
          )
        }
        renderItem={({ item }) => (
          <PackRow
            pack={item}
            installed={installedIds.has(item.id)}
            onPress={() =>
              router.push({ pathname: '/settings/packs/[slug]', params: { slug: item.slug } })
            }
          />
        )}
        ListFooterComponent={
          // The other half of "we author them, others ask". Deliberately quiet
          // and at the bottom: it is an offer, not a form somebody must fill in
          // before the shelf is useful.
          <Pressable
            accessibilityRole="button"
            onPress={() => setAsking(true)}
            style={({ pressed }) => ({
              paddingVertical: theme.spacing.xl,
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <Text variant="caption" tone="brand" align="center">
              {t.packs.askTitle}
            </Text>
          </Pressable>
        }
      />

      {asking ? <AskSheet onClose={() => setAsking(false)} /> : null}
    </Screen>
  );
}

function PackRow({
  pack,
  installed,
  onPress,
}: {
  pack: ShelfPack;
  installed: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={pack.title}
      onPress={onPress}
      style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
    >
      <Card style={{ marginBottom: theme.spacing.md, gap: theme.spacing.sm }}>
        <Row style={{ alignItems: 'center', gap: theme.spacing.sm }}>
          <Text variant="subheading" style={{ flex: 1 }} numberOfLines={1}>
            {pack.title}
          </Text>
          {installed ? (
            <Row style={{ gap: theme.spacing.xs, alignItems: 'center' }}>
              <Ionicons name="checkmark-circle" size={iconSize.md} color={theme.color.positive} />
              <Text variant="micro" tone="positive">
                {t.packs.installed}
              </Text>
            </Row>
          ) : null}
        </Row>
        <Text variant="caption" tone="muted" numberOfLines={2}>
          {pack.summary}
        </Text>
        {/* A few of the actual chips, so the shelf shows what is inside rather
            than only claiming a number. */}
        <Row style={{ gap: theme.spacing.xs, flexWrap: 'wrap' }}>
          {pack.entries.slice(0, 4).map((entry) => (
            <Row
              key={entry.key}
              style={{
                gap: theme.spacing.xs,
                alignItems: 'center',
                paddingVertical: theme.spacing.xs,
                paddingHorizontal: theme.spacing.sm,
                borderRadius: theme.radius.sm,
                backgroundColor: theme.tint[entry.tint].bg,
              }}
            >
              <Ionicons
                name={entry.icon as keyof typeof Ionicons.glyphMap}
                size={iconSize.sm}
                color={theme.tint[entry.tint].ink}
              />
              <Text variant="micro" style={{ color: theme.tint[entry.tint].ink }}>
                {entry.label}
              </Text>
            </Row>
          ))}
        </Row>
        <Text variant="micro" tone="faint">
          {plural(locale, pack.entries.length, t.packs.includes)}
        </Text>
      </Card>
    </Pressable>
  );
}

/** One sentence, one row, nothing anybody else ever sees. */
function AskSheet({ onClose }: { onClose: () => void }) {
  const theme = useTheme();
  const { t } = useStrings();
  const request = useRequestPack();
  const [body, setBody] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = (): void => {
    if (body.trim().length === 0 || request.isPending) return;
    setError(null);
    request.mutate(body, {
      onSuccess: () => setSent(true),
      onError: (caught) => setError(friendlyError(caught, t.couldNotSave, 'packs.request')),
    });
  };

  return (
    <Sheet visible onClose={onClose} closeLabel={t.common.close}>
      <View style={{ gap: theme.spacing.lg }}>
        <Text variant="heading">{t.packs.askTitle}</Text>
        {sent ? (
          <>
            <Text variant="body" tone="muted">
              {t.packs.askSent}
            </Text>
            <Button label={t.common.close} size="lg" fullWidth onPress={onClose} />
          </>
        ) : (
          <>
            <Text variant="caption" tone="muted">
              {t.packs.askBody}
            </Text>
            <TextInput
              value={body}
              onChangeText={setBody}
              accessibilityLabel={t.packs.askPlaceholder}
              placeholder={t.packs.askPlaceholder}
              placeholderTextColor={theme.color.textFaint}
              multiline
              maxLength={500}
              style={{
                minHeight: 96,
                fontSize: 16,
                color: theme.color.text,
                textAlignVertical: 'top',
                padding: theme.spacing.lg,
                backgroundColor: theme.color.surfaceMuted,
                borderRadius: theme.radius.md,
              }}
            />
            {error ? (
              <Text variant="caption" tone="negative" accessibilityRole="alert">
                {error}
              </Text>
            ) : null}
            <Button
              label={t.packs.askSend}
              size="lg"
              fullWidth
              onPress={send}
              disabled={body.trim().length === 0 || request.isPending}
            />
          </>
        )}
      </View>
    </Sheet>
  );
}
