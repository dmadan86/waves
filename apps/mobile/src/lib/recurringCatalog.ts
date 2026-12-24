/**
 * The things people pay for month after month, as tiles. Pure data and functions: no logos or
 * images, just a brand colour with a letter (or an Ionicons glyph for generic items), so nothing
 * here is a trademarked asset. Everyone sees the global items; a region adds its own.
 */

export type RecurringSection =
  'watch' | 'listen' | 'food' | 'cloud' | 'phone' | 'home' | 'health' | 'learning';

export const RECURRING_SECTIONS: readonly RecurringSection[] = [
  'watch',
  'listen',
  'food',
  'cloud',
  'phone',
  'home',
  'health',
  'learning',
];

export interface RecurringItem {
  id: string;
  name: string;
  /** Extra words the search matches (lowercase). */
  aliases?: readonly string[];
  section: RecurringSection;
  /** A `CategoryId` the entry form already knows. */
  category: string;
  /** Tile background. */
  color: string;
  /** Letter / glyph colour; white unless the tile is light. */
  fg?: string;
  /** One or two characters drawn on the tile, unless `icon` is set. */
  mark: string;
  /** An Ionicons name for generic items (rent, electricity). */
  icon?: string;
  /** ISO region codes this item is for; absent means everywhere. */
  regions?: readonly string[];
}

const I = (
  id: string,
  name: string,
  section: RecurringSection,
  category: string,
  color: string,
  mark: string,
  extra: Partial<RecurringItem> = {},
): RecurringItem => ({ id, name, section, category, color, mark, ...extra });
const G = (
  id: string,
  name: string,
  section: RecurringSection,
  category: string,
  icon: string,
  aliases: string[] = [],
  regions?: string[],
): RecurringItem => ({
  id,
  name,
  section,
  category,
  color: '#475569',
  mark: '',
  icon,
  aliases,
  ...(regions ? { regions } : {}),
});

export const RECURRING_CATALOG: readonly RecurringItem[] = [
  // Watch
  I('netflix', 'Netflix', 'watch', 'entertainment', '#E50914', 'N'),
  I('prime-video', 'Prime Video', 'watch', 'entertainment', '#0B6FA8', 'P', {
    aliases: ['amazon prime', 'prime'],
  }),
  I('apple-tv', 'Apple TV', 'watch', 'entertainment', '#111111', 'TV', { aliases: ['apple tv+'] }),
  I('youtube-premium', 'YouTube Premium', 'watch', 'entertainment', '#FFFFFF', 'Y', {
    fg: '#CC0000',
    aliases: ['youtube', 'yt'],
  }),
  I('jiohotstar', 'JioHotstar', 'watch', 'entertainment', '#1F3FBF', 'JH', {
    aliases: ['hotstar', 'disney hotstar'],
    regions: ['IN'],
  }),
  I('sonyliv', 'Sony LIV', 'watch', 'entertainment', '#1B1B1B', 'S', { regions: ['IN'] }),
  I('zee5', 'ZEE5', 'watch', 'entertainment', '#6A2BB8', 'Z5', { regions: ['IN'] }),
  I('tata-play', 'Tata Play', 'watch', 'entertainment', '#B0307F', 'T', {
    aliases: ['dth', 'tata sky'],
    regions: ['IN'],
  }),
  I('hulu-tv', 'Hulu', 'watch', 'entertainment', '#168A4B', 'H', { regions: ['US'] }),
  I('max', 'Max', 'watch', 'entertainment', '#3B2BD6', 'M', {
    aliases: ['hbo'],
    regions: ['US'],
  }),
  I('disney-plus', 'Disney+', 'watch', 'entertainment', '#113CCF', 'D+', {
    regions: ['US', 'GB', 'AU'],
  }),
  I('peacock', 'Peacock', 'watch', 'entertainment', '#111111', 'P', { regions: ['US'] }),
  I('paramount-plus', 'Paramount+', 'watch', 'entertainment', '#0A5BDB', 'P+', {
    regions: ['US'],
  }),
  I('now', 'NOW', 'watch', 'entertainment', '#0A8A7A', 'N', {
    aliases: ['now tv'],
    regions: ['GB'],
  }),
  I('sky', 'Sky', 'watch', 'entertainment', '#0A5BA8', 'S', { regions: ['GB'] }),
  I('osn-plus', 'OSN+', 'watch', 'entertainment', '#1B1B1B', 'O+', { regions: ['AE'] }),
  I('shahid', 'Shahid', 'watch', 'entertainment', '#0F8A57', 'Sh', { regions: ['AE'] }),
  I('stan', 'Stan', 'watch', 'entertainment', '#0A5BDB', 'S', { regions: ['AU'] }),
  I('binge', 'Binge', 'watch', 'entertainment', '#B0307F', 'B', { regions: ['AU'] }),
  I('kayo', 'Kayo', 'watch', 'entertainment', '#0F8A57', 'K', {
    aliases: ['sport'],
    regions: ['AU'],
  }),
  // Listen
  I('spotify', 'Spotify', 'listen', 'entertainment', '#178A3E', 'S'),
  I('apple-music', 'Apple Music', 'listen', 'entertainment', '#E0243F', 'M'),
  I('audible', 'Audible', 'listen', 'entertainment', '#D96A00', 'A', { aliases: ['audiobooks'] }),
  // Food, rides & shopping
  I('swiggy-one', 'Swiggy One', 'food', 'food', '#D9531E', 'S', {
    aliases: ['swiggy'],
    regions: ['IN'],
  }),
  I('zomato-gold', 'Zomato Gold', 'food', 'food', '#D41F3A', 'Z', {
    aliases: ['zomato'],
    regions: ['IN'],
  }),
  I('doordash', 'DoorDash DashPass', 'food', 'food', '#D93A1E', 'D', {
    aliases: ['dashpass'],
    regions: ['US'],
  }),
  I('uber-one', 'Uber One', 'food', 'travel', '#111111', 'U', {
    aliases: ['uber'],
    regions: ['US', 'AU'],
  }),
  I('deliveroo', 'Deliveroo Plus', 'food', 'food', '#0A8A7A', 'D', { regions: ['GB'] }),
  I('talabat', 'Talabat Pro', 'food', 'food', '#D9531E', 'T', { regions: ['AE'] }),
  // Cloud & AI
  I('chatgpt', 'ChatGPT', 'cloud', 'other', '#0F7A62', 'C', { aliases: ['openai', 'gpt'] }),
  I('claude', 'Claude', 'cloud', 'other', '#C2562B', 'C', { aliases: ['anthropic'] }),
  I('icloud', 'iCloud+', 'cloud', 'other', '#2D7DDB', 'iC', { aliases: ['apple storage'] }),
  I('google-one', 'Google One', 'cloud', 'other', '#2F6FDB', 'G', { aliases: ['google storage'] }),
  I('microsoft-365', 'Microsoft 365', 'cloud', 'other', '#C2410C', 'M', {
    aliases: ['office', 'onedrive'],
  }),
  // Phone & internet
  G('internet', 'Internet', 'phone', 'home', 'wifi-outline', ['broadband', 'wifi', 'fibre']),
  G('phone-bill', 'Phone bill', 'phone', 'home', 'call-outline', [
    'mobile',
    'recharge',
    'sim card',
  ]),
  I('jio', 'Jio', 'phone', 'home', '#1F3FBF', 'Jio', { aliases: ['jiofiber'], regions: ['IN'] }),
  I('airtel', 'Airtel', 'phone', 'home', '#D41F3A', 'A', { regions: ['IN'] }),
  I('vi', 'Vi', 'phone', 'home', '#C2185B', 'Vi', { aliases: ['vodafone idea'], regions: ['IN'] }),
  I('verizon', 'Verizon', 'phone', 'home', '#CD040B', 'V', { regions: ['US'] }),
  I('att', 'AT&T', 'phone', 'home', '#0A6BB8', 'AT', { regions: ['US'] }),
  I('tmobile', 'T-Mobile', 'phone', 'home', '#D6006E', 'T', { regions: ['US'] }),
  I('xfinity', 'Comcast Xfinity', 'phone', 'home', '#3B2BD6', 'X', {
    aliases: ['comcast'],
    regions: ['US'],
  }),
  I('bt', 'BT', 'phone', 'home', '#5B2BB8', 'BT', { regions: ['GB'] }),
  I('ee', 'EE', 'phone', 'home', '#0A7A7A', 'EE', { regions: ['GB'] }),
  I('vodafone', 'Vodafone', 'phone', 'home', '#D41F1F', 'V', { regions: ['GB'] }),
  I('o2', 'O2', 'phone', 'home', '#0A4FD6', 'O2', { regions: ['GB'] }),
  I('etisalat', 'Etisalat e&', 'phone', 'home', '#D41F1F', 'e&', {
    aliases: ['e&', 'etisalat'],
    regions: ['AE'],
  }),
  I('du', 'du', 'phone', 'home', '#0A5BA8', 'du', { regions: ['AE'] }),
  I('telstra', 'Telstra', 'phone', 'home', '#0A5BDB', 'T', { regions: ['AU'] }),
  I('optus', 'Optus', 'phone', 'home', '#0F8A8A', 'O', { regions: ['AU'] }),
  // Home & bills
  G('rent', 'Rent', 'home', 'home', 'home-outline', ['house rent', 'mortgage', 'emi']),
  G('electricity', 'Electricity', 'home', 'home', 'flash-outline', ['power', 'current bill']),
  G('water', 'Water', 'home', 'home', 'water-outline'),
  G('gas', 'Gas', 'home', 'home', 'flame-outline', ['cylinder', 'lpg']),
  G('maid', 'Maid or driver', 'home', 'home', 'person-outline', [
    'help',
    'cook',
    'cleaner',
    'driver',
  ]),
  G('insurance', 'Insurance', 'home', 'other', 'shield-checkmark-outline', ['premium', 'policy']),
  I('lic', 'LIC', 'home', 'other', '#0A5BA8', 'LIC', {
    aliases: ['life insurance'],
    regions: ['IN'],
  }),
  G('council-tax', 'Council tax', 'home', 'home', 'business-outline', [], ['GB']),
  G('tv-licence', 'TV licence', 'home', 'home', 'tv-outline', [], ['GB']),
  I('dewa', 'DEWA', 'home', 'home', '#0F7A62', 'D', {
    aliases: ['electricity', 'water'],
    regions: ['AE'],
  }),
  // Health & fitness
  G('gym', 'Gym', 'health', 'health', 'barbell-outline', ['fitness', 'membership']),
  I('cult-fit', 'Cult.fit', 'health', 'health', '#D41F3A', 'C', {
    aliases: ['cultfit'],
    regions: ['IN'],
  }),
  I('planet-fitness', 'Planet Fitness', 'health', 'health', '#6A2BB8', 'PF', { regions: ['US'] }),
  // Learning
  I('duolingo', 'Duolingo', 'learning', 'other', '#3B8A1E', 'D'),
  G('school-fees', 'School fees', 'learning', 'other', 'school-outline', ['tuition', 'college']),
];

/** The twelve tiles on the empty screen, by region; any other region gets `popular.default`. */
const POPULAR: Record<string, readonly string[]> = {
  IN: [
    'netflix',
    'spotify',
    'jiohotstar',
    'youtube-premium',
    'prime-video',
    'chatgpt',
    'icloud',
    'google-one',
    'jio',
    'airtel',
    'rent',
    'electricity',
  ],
  US: [
    'netflix',
    'spotify',
    'hulu-tv',
    'disney-plus',
    'max',
    'youtube-premium',
    'prime-video',
    'chatgpt',
    'icloud',
    'verizon',
    'rent',
    'electricity',
  ],
  GB: [
    'netflix',
    'spotify',
    'disney-plus',
    'now',
    'prime-video',
    'youtube-premium',
    'chatgpt',
    'icloud',
    'ee',
    'rent',
    'electricity',
    'council-tax',
  ],
  AE: [
    'netflix',
    'spotify',
    'osn-plus',
    'shahid',
    'youtube-premium',
    'prime-video',
    'chatgpt',
    'icloud',
    'etisalat',
    'du',
    'rent',
    'dewa',
  ],
  AU: [
    'netflix',
    'spotify',
    'stan',
    'binge',
    'disney-plus',
    'youtube-premium',
    'prime-video',
    'chatgpt',
    'telstra',
    'optus',
    'rent',
    'electricity',
  ],
  default: [
    'netflix',
    'spotify',
    'youtube-premium',
    'prime-video',
    'apple-tv',
    'chatgpt',
    'icloud',
    'google-one',
    'internet',
    'phone-bill',
    'rent',
    'electricity',
  ],
};

const norm = (region: string | null | undefined): string => (region ?? '').trim().toUpperCase();

/** Items this region sees: the global ones plus its own. */
export function catalogFor(region: string | null | undefined): RecurringItem[] {
  const r = norm(region);
  return RECURRING_CATALOG.filter((item) => !item.regions || item.regions.includes(r));
}

/** Twelve popular tiles for the empty state. */
export function popularFor(region: string | null | undefined): RecurringItem[] {
  const visible = catalogFor(region);
  const ids = POPULAR[norm(region)] ?? POPULAR.default!;
  return ids.flatMap((id) => visible.find((item) => item.id === id) ?? []);
}

/** Search by name or alias, across everything this region sees. Empty query returns all. */
export function searchCatalog(region: string | null | undefined, query: string): RecurringItem[] {
  const q = query.trim().toLowerCase();
  const all = catalogFor(region);
  if (!q) return all;
  return all.filter(
    (item) =>
      item.name.toLowerCase().includes(q) || (item.aliases ?? []).some((a) => a.includes(q)),
  );
}
