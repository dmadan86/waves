const labels: Record<string, string> = {
  en: 'Excel workbook',
  ta: 'Excel பணிப்புத்தகம்',
  hi: 'Excel कार्यपुस्तिका',
  ar: 'مصنف Excel',
};

export function exportFormatLabel(locale: string): string {
  return labels[locale.split(/[-_]/)[0]?.toLowerCase() ?? 'en'] ?? labels.en!;
}
