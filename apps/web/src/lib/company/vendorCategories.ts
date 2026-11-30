/** Keys saved for the six preset vendor categories; typed text and old translated labels stay as they are. */
export const VENDOR_CATEGORY_KEYS = [
  'supplier',
  'contractor',
  'landlord',
  'utilities',
  'transport',
  'other',
] as const;

type Strings = Readonly<Record<string, string>>;

/** The six presets' labels by key, from the vendor strings. */
export const categoryLabels = (s: {
  catSupplier: string;
  catContractor: string;
  catLandlord: string;
  catUtilities: string;
  catTransport: string;
  catOther: string;
}): Strings => ({
  supplier: s.catSupplier,
  contractor: s.catContractor,
  landlord: s.catLandlord,
  utilities: s.catUtilities,
  transport: s.catTransport,
  other: s.catOther,
});

export const categoryToKey = (label: string, labels: Strings): string =>
  VENDOR_CATEGORY_KEYS.find((k) => labels[k] === label) ?? label;

export const categoryLabel = (stored: string, labels: Strings): string =>
  (VENDOR_CATEGORY_KEYS as readonly string[]).includes(stored)
    ? (labels[stored] ?? stored)
    : stored;
