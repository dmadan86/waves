import { useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { Linking, ScrollView, View } from 'react-native';

import { buildReceipt, receiptLabel, receiptStatus } from '@waves/core';
import { Button, Screen, Text, useTheme } from '@waves/ui';

import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { Pill, useMethodLabels, useVendorFormat } from '@/components/company/vendors/parts';
import { PlainHeader, ScenicBody, StandardCard } from '@/components/standard';
import { StalledSyncBanner } from '@/components/SyncBanner';
import { useCompanyEntries } from '@/data/companyEntries';
import { useCompanyVendors } from '@/data/companyVendors';
import { fill, useStrings } from '@/i18n';
import { router } from '@/lib/navigation';
import { reminderUrls } from '@/lib/paymentProof';
import { renderReceiptHtml, shareHtmlAsPdf } from '@/lib/vendorPdf';

export default function CompanyVendorReceiptScreen() {
  const { id = '', entryId = '' } = useLocalSearchParams<{ id: string; entryId?: string }>();
  const theme = useTheme();
  const { t } = useStrings();
  const s = t.companyVendors;
  const view = useCompanyVendors(id);
  const company = useCompanyEntries(id);
  const f = useVendorFormat(view.currency);
  const methods = useMethodLabels();
  const [error, setError] = useState(false);
  const [collapseRef, collapse] = useCollapsingTitle();
  const line = view.lines.find((l) => l.id === entryId && l.kind === 'payment');
  const vendor = line ? view.vendors.find((v) => v.id === line.vendorId) : undefined;
  if (!line || !vendor)
    return (
      <Screen edges={[]}>
        <PlainHeader title={s.receiptTitle} />
        <ScenicBody flush>
          {/* Opened right after recording: a refused payment (OVERPAYMENT, say) has no receipt;
              say why rather than only "not found". */}
          <StalledSyncBanner groupId={id} />
          <Text tone="muted">{s.notFound}</Text>
        </ScenicBody>
      </Screen>
    );
  const r = buildReceipt(
    line,
    vendor,
    view.lines.filter((l) => l.vendorId === vendor.id),
  );
  const status = {
    pending: s.waitingSync,
    disputed: s.notReceived,
    received: s.received,
    // Only a vendor who uses the app can confirm; for the rest it is simply recorded.
    recorded: vendor.memberId ? s.waitingVendor : s.recorded,
  }[receiptStatus(r)];
  const rows: [string, string][] = [
    [s.companyLabel, company.name],
    [s.vendorLabel, vendor.name],
    [s.dateLabel, f.date(r.date)],
    ...(r.method ? [[s.method, methods[r.method] ?? r.method] as [string, string]] : []),
    ...(r.reference ? [[s.reference, r.reference] as [string, string]] : []),
    [
      s.balanceAfter,
      r.balanceAfter < 0n ? `${f.money(-r.balanceAfter)} ${s.advance}` : f.money(r.balanceAfter),
    ],
    ...(r.disputed && r.disputeNote ? [[s.vendorSays, r.disputeNote] as [string, string]] : []),
  ];
  const share = async () => {
    setError(false);
    const html = renderReceiptHtml(
      r,
      company.name,
      {
        ...s,
        methods,
        recorded: s.recorded,
        received: s.received,
        waitingSync: s.waitingSync,
        notReceived: s.notReceived,
        vendorSays: s.vendorSays,
      },
      f,
    );
    try {
      if (!(await shareHtmlAsPdf(html, `${s.receipt} ${receiptLabel(r.receiptNo)}`)))
        setError(true);
    } catch {
      setError(true);
    }
  };
  const whatsapp = () => {
    const text = `${s.receiptTitle} ${receiptLabel(r.receiptNo)}: ${f.money(r.amount)} · ${company.name}`;
    const urls = reminderUrls(vendor.phone, text);
    if (urls.length) void Linking.openURL(urls[1]!);
  };
  return (
    <Screen edges={[]}>
      <PlainHeader title={s.receiptTitle} collapse={collapse} />
      <ScrollView
        ref={collapseRef}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingBottom: theme.spacing.xxl }}
      >
        <LargeTitle collapse={collapse} title={s.receiptTitle} padded />
        <ScenicBody flush>
          <StandardCard style={{ gap: theme.spacing.md }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ color: theme.color.brand, fontWeight: '800' }}>waves</Text>
              <Text tone="muted">
                {s.receipt} {receiptLabel(r.receiptNo)}
              </Text>
            </View>
            <Text tabular style={{ fontSize: 30, fontWeight: '800' }}>
              {f.money(r.amount)}
            </Text>
            <Text tone="muted">{fill(s.paidTo, { name: vendor.name })}</Text>
            <Pill
              label={status}
              tone={r.disputed && !r.pending ? 'bad' : r.received ? 'good' : undefined}
            />
            {rows.map(([k, v]) => (
              <View key={k} style={{ flexDirection: 'row', gap: theme.spacing.md }}>
                <Text tone="muted" style={{ width: '38%' }}>
                  {k}
                </Text>
                <Text style={{ flex: 1 }}>{v}</Text>
              </View>
            ))}
            <Text variant="caption" tone="muted">
              {s.receiptFooter}
            </Text>
          </StandardCard>
          <Button
            fullWidth
            label={s.openVendorLedger}
            onPress={() => router.replace(`/group/${id}/company-vendor?vendorId=${vendor.id}`)}
          />
          <Button
            fullWidth
            label={s.entryDetails}
            onPress={() => router.push(`/group/${id}/company-vendor-line?entryId=${line.id}`)}
          />
          {/* One per line: side by side, half the width cut "Share on WhatsApp" to
              "Share on What…" (and longer still in Tamil). */}
          <Button label={s.downloadPdf} variant="brand" fullWidth onPress={() => void share()} />
          {vendor.phone ? <Button label={s.shareWhatsapp} fullWidth onPress={whatsapp} /> : null}
          {error ? (
            <Text variant="caption" tone="negative">
              {s.pdfFailed}
            </Text>
          ) : null}
        </ScenicBody>
      </ScrollView>
    </Screen>
  );
}
