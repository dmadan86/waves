/** Company storage: how much of the company's photo space is used. Same look as the personal Storage screen. */

import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import type { PurchasesStoreProduct } from 'react-native-purchases';
import { ScrollView, View } from 'react-native';

import {
  Button,
  Row,
  Screen,
  Sheet,
  Skeleton,
  Text,
  useTabBarClearance,
  useTheme,
} from '@waves/ui';

import { PlainHeader, StandardCard } from '@/components/standard';
import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { useCompanyEntries } from '@/data/companyEntries';
import { useCompanyStorage } from '@/data/companyStorage';
import { useStrings } from '@/i18n';
import { formatBytes } from '@/lib/bytes';
import { backend } from '@/lib/backend';
import { useDialog } from '@/lib/dialog';
import {
  buyCompanyStoragePack,
  hasActiveCompanyStoragePack,
  loadCompanyStoragePacks,
} from '@/lib/purchases';

export default function CompanyStorageScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = id ?? '';
  const theme = useTheme();
  const clearance = useTabBarClearance();
  const { t, locale } = useStrings();
  const usage = useCompanyStorage(groupId);
  const view = useCompanyEntries(groupId);
  const queryClient = useQueryClient();
  const { notify } = useDialog();
  const [collapseRef, collapse] = useCollapsingTitle();
  // Only the owner buys, and only once the store actually returns the products.
  const [packs, setPacks] = useState<PurchasesStoreProduct[]>([]);
  const [buying, setBuying] = useState(false);
  const [sheet, setSheet] = useState(false);
  useEffect(() => {
    let live = true;
    if (view.isOwner) void loadCompanyStoragePacks().then((found) => live && setPacks(found));
    return () => {
      live = false;
    };
  }, [view.isOwner]);
  const buy = async (pack: PurchasesStoreProduct) => {
    if (buying) return;
    // This store account already pays a pack for another company: a store product change would
    // replace that pack instead of adding one.
    if (hasActiveCompanyStoragePack()) {
      const { data: holder, error } = await backend.rpc('waves_my_pack_company');
      if (error) {
        await notify({ title: t.companyStorage.buyFailed, tone: 'danger' });
        return;
      }
      if (holder && holder !== groupId) {
        setSheet(false);
        await notify({ title: t.companyStorage.packElsewhere });
        return;
      }
    }
    setBuying(true);
    try {
      const outcome = await buyCompanyStoragePack(pack, groupId);
      if (outcome === 'cancelled') return;
      setSheet(false);
      await notify({
        title: outcome === 'pending' ? t.companyStorage.pending : t.companyStorage.bought,
      });
      // The store tells the server first; look again shortly.
      setTimeout(
        () => void queryClient.invalidateQueries({ queryKey: ['company-storage', groupId] }),
        5000,
      );
    } catch {
      await notify({ title: t.companyStorage.buyFailed, tone: 'danger' });
    } finally {
      setBuying(false);
    }
  };
  const data = usage.data;
  const quota = data?.quotaBytes ?? null;
  const fraction = data && quota !== null ? (quota > 0 ? data.usedBytes / quota : 1) : 0;
  const percent = Math.min(100, Math.round(fraction * 100));
  const full = !!data && quota !== null && data.usedBytes >= quota;
  const fill = full ? theme.color.negative : theme.color.brand;

  return (
    <Screen edges={[]}>
      <PlainHeader title={t.companyStorage.title} collapse={collapse} />
      <ScrollView
        ref={collapseRef}
        scrollEventThrottle={16}
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.lg,
          paddingBottom: clearance,
          paddingTop: theme.spacing.xs,
          gap: theme.spacing.sm,
        }}
        showsVerticalScrollIndicator={false}
      >
        <LargeTitle collapse={collapse} title={t.companyStorage.title} />
        {usage.isError && !data ? (
          <StandardCard style={{ gap: theme.spacing.sm }}>
            <Text variant="body" tone="muted">
              {t.companyStorage.loading}
            </Text>
            <Button label={t.retry} fullWidth onPress={() => usage.refetch()} />
          </StandardCard>
        ) : (
          <StandardCard style={{ gap: theme.spacing.sm }}>
            {data ? (
              <>
                <Row style={{ alignItems: 'baseline', gap: theme.spacing.sm }}>
                  <Text style={{ flex: 1, fontSize: 18, fontWeight: '800' }} numberOfLines={1}>
                    {quota === null
                      ? formatBytes(data.usedBytes, locale)
                      : t.companyStorage.usedOfQuota
                          .replace('{used}', formatBytes(data.usedBytes, locale))
                          .replace('{quota}', formatBytes(quota, locale))}
                  </Text>
                  {quota === null ? null : (
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: '700',
                        color: full ? theme.color.negative : theme.color.textMuted,
                      }}
                    >
                      {t.companyStorage.percentUsed.replace('{percent}', String(percent))}
                    </Text>
                  )}
                </Row>
                {quota === null ? null : (
                  <View
                    style={{
                      flexDirection: 'row',
                      height: 6,
                      borderRadius: 3,
                      backgroundColor: theme.color.surfaceMuted,
                      overflow: 'hidden',
                    }}
                  >
                    <View
                      style={{
                        width: `${Math.max(percent, data.usedBytes > 0 ? 4 : 0)}%`,
                        backgroundColor: fill,
                        borderRadius: 3,
                      }}
                    />
                  </View>
                )}
                <Text
                  style={{
                    fontSize: 12,
                    color: full ? theme.color.negative : theme.color.textMuted,
                  }}
                >
                  {full ? t.companyStorage.full : t.companyStorage.note}
                </Text>
              </>
            ) : (
              <Skeleton width="100%" height={40} />
            )}
          </StandardCard>
        )}
        {packs.length > 0 ? (
          <Button label={t.companyStorage.addMore} fullWidth onPress={() => setSheet(true)} />
        ) : null}
      </ScrollView>
      {packs.length > 0 ? (
        <Sheet visible={sheet} onClose={() => setSheet(false)} closeLabel={t.common.close}>
          <View style={{ gap: theme.spacing.md }}>
            <Text variant="title">{t.companyStorage.addMore}</Text>
            {packs.map((pack) => (
              <Button
                key={pack.identifier}
                label={t.companyStorage.packLine
                  .replace('{size}', pack.identifier.includes('5gb') ? '5 GB' : '1 GB')
                  .replace('{price}', pack.priceString)}
                fullWidth
                disabled={buying}
                onPress={() => void buy(pack)}
              />
            ))}
            <Text variant="caption" tone="muted">
              {t.companyStorage.packNote}
            </Text>
          </View>
        </Sheet>
      ) : null}
    </Screen>
  );
}
