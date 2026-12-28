/**
 * What the recurring payment picker offers, by section, for every country: each service with the
 * category and frequency its rule starts on. Brand names are spelled as the brand does; the
 * everyday ones (rent, gym) are named by the string table.
 */

import { CategoryId, Frequency } from '@waves/core';

import {
  brandChoice,
  choiceNamed,
  iconChoice,
  offeredIn,
  type BrandRow,
  type Choice,
  type Labels,
} from './marks';

export type ServiceSection =
  'watch' | 'listen' | 'shop' | 'work' | 'social' | 'health' | 'phone' | 'home' | 'money';

export type GenericServiceId =
  | 'gym'
  | 'school'
  | 'childcare'
  | 'mobile'
  | 'broadband'
  | 'tv'
  | 'rent'
  | 'electricity'
  | 'gas'
  | 'water'
  | 'help'
  | 'society'
  | 'milk'
  | 'newspaper'
  | 'parking'
  | 'loan'
  | 'investing'
  | 'insurance'
  | 'donation';

export interface Service extends Choice {
  readonly section: ServiceSection;
  readonly category: CategoryId;
  readonly frequency: Frequency;
}

const { Entertainment: Fun, Food, Travel, Shopping, Health, Home, Other, Groceries } = CategoryId;

const brands = (
  section: ServiceSection,
  category: CategoryId,
  rows: readonly BrandRow[],
): readonly Service[] =>
  rows.map((row) => ({
    ...brandChoice(row),
    section,
    category,
    frequency: Frequency.Monthly,
  }));

const everyday = (
  section: ServiceSection,
  id: GenericServiceId,
  icon: string,
  category: CategoryId,
  frequency: Frequency = Frequency.Monthly,
): Service => ({ ...iconChoice(id, icon), section, category, frequency });

const GULF = 'AE SA QA KW BH OM';
const NORDIC = 'SE NO DK FI IS';
const LATAM = 'MX AR CO CL PE UY EC';

/** In the order the picker shows them, section by section. */
export const SERVICES: readonly Service[] = [
  ...brands('watch', Fun, [
    ['netflix', 'Netflix'],
    ['jiohotstar', 'JioHotstar', 'IN'],
    ['disneyplus', 'Disney+', '!IN', 'D+', '#0E2A6B'],
    ['primevideo', 'Prime Video'],
    ['youtube', 'YouTube Premium'],
    ['appletv', 'Apple TV'],
    ['hulu', 'Hulu', 'US', 'hulu', '#1CE783', '#000000'],
    ['hbo', 'HBO Max', '!IN'],
    ['paramountplus', 'Paramount+', '!IN'],
    ['peacock', 'Peacock', 'US', 'P', '#000000', '#FFC629'],
    ['youtubetv', 'YouTube TV', 'US'],
    ['fubo', 'Fubo', 'US CA'],
    ['starz', 'Starz', 'US CA'],
    ['sonyliv', 'Sony LIV', 'IN', 'LIV', '#1B1464'],
    ['zee5', 'ZEE5', 'IN', 'Z5', '#2B1A3D'],
    ['sunnxt', 'Sun NXT', 'IN', 'SUN', '#E4572E'],
    ['sky', 'Sky', 'GB IE'],
    ['nowtv', 'NOW', 'GB IE', 'NOW', '#00818A'],
    ['itvx', 'ITVX Premium', 'GB'],
    ['channel4', 'Channel 4', 'GB'],
    ['tvlicence', 'TV Licence', 'GB', 'TV', '#1F2A44'],
    ['rtl', 'RTL+', 'DE AT'],
    ['joyn', 'Joyn', 'DE AT CH', 'joyn', '#1A1A1A'],
    ['wow', 'WOW', 'DE', 'WOW', '#5B1E8C'],
    ['canalplus', 'Canal+', 'FR PL BE CH', 'C+', '#000000'],
    ['molotov', 'Molotov', 'FR', 'M', '#FFCF00', '#000000'],
    ['movistarplus', 'Movistar Plus+', 'ES', 'M+', '#019DF4'],
    ['videoland', 'Videoland', 'NL', 'VL', '#E4002B'],
    ['viaplay', 'Viaplay', `${NORDIC} NL PL`],
    ['tv4play', 'TV4 Play', 'SE'],
    ['tv2play', 'TV 2 Play', 'NO DK', 'TV2', '#D0021B'],
    ['stan', 'Stan', 'AU', 'Stan', '#0072FF'],
    ['binge', 'Binge', 'AU', 'BNG', '#C1006E'],
    ['foxtel', 'Foxtel', 'AU'],
    ['crave', 'Crave', 'CA', 'crv', '#0093D0'],
    ['neon', 'Neon', 'NZ', 'neon', '#E6007E'],
    ['globoplay', 'Globoplay', 'BR', 'gp', '#FB0D1B'],
    ['vix', 'ViX', `US ${LATAM}`, 'ViX', '#FF5900'],
    ['shahid', 'Shahid', `${GULF} EG JO LB MA`, 'S', '#0B1E3F', '#1FC38E'],
    ['osnplus', 'OSN+', `${GULF} EG JO LB`, 'OSN', '#000000'],
    ['starzplay', 'STARZPLAY', `${GULF} EG`, 'SP', '#1A1A2E'],
    ['showmax', 'Showmax', 'ZA NG KE GH', 'SMX', '#D6006D'],
    ['dstv', 'DStv', 'ZA NG KE GH UG TZ ZM', 'DStv', '#0090D4'],
    ['viu', 'Viu', 'SG MY ID TH PH HK AE', 'viu', '#FFC200', '#000000'],
    ['iqiyi', 'iQIYI', 'CN TW SG MY TH', 'iQ', '#00CC36'],
    ['bilibili', 'Bilibili', 'CN'],
    ['tencentvideo', 'Tencent Video', 'CN', '腾讯', '#FF6A00'],
    ['unext', 'U-NEXT', 'JP', 'U-N', '#0A0A0A'],
    ['abema', 'ABEMA', 'JP', 'AB', '#00B900'],
    ['tving', 'TVING', 'KR', 'TV', '#FF153C'],
    ['wavve', 'Wavve', 'KR', 'wv', '#1351F9'],
    ['vidio', 'Vidio', 'ID', 'V', '#ED203D'],
    ['dazn', 'DAZN'],
    ['crunchyroll', 'Crunchyroll'],
    ['mubi', 'MUBI'],
    ['plex', 'Plex Pass'],
    ['vimeo', 'Vimeo'],
    ['letterboxd', 'Letterboxd'],
  ]),

  ...brands('listen', Fun, [
    ['spotify', 'Spotify'],
    ['applemusic', 'Apple Music'],
    ['youtubemusic', 'YouTube Music'],
    ['amazonmusic', 'Amazon Music'],
    ['audible', 'Audible'],
    ['jiosaavn', 'JioSaavn', 'IN', 'js', '#2BC5B4'],
    ['deezer', 'Deezer', '!IN CN JP'],
    ['tidal', 'Tidal', '!IN CN'],
    ['qobuz', 'Qobuz', 'FR DE GB US IT ES NL BE CH AT', 'Q', '#0F0F0F'],
    ['soundcloud', 'SoundCloud Go'],
    ['pandora', 'Pandora', 'US'],
    ['siriusxm', 'SiriusXM', 'US CA', 'SXM', '#0000EB'],
    ['anghami', 'Anghami', `${GULF} EG JO LB MA`, 'A', '#8D00F2'],
    ['boomplay', 'Boomplay', 'NG KE GH TZ', 'B', '#00C4D6'],
    ['audiomack', 'Audiomack', 'US NG GH KE'],
    ['melon', 'Melon', 'KR', 'M', '#00CD3C'],
    ['storytel', 'Storytel', `${NORDIC} NL PL TR IN`, 'S', '#FF5C28'],
    ['pocketcasts', 'Pocket Casts'],
    ['scribd', 'Scribd'],
  ]),

  ...brands('shop', Food, [
    ['swiggy', 'Swiggy One', 'IN'],
    ['zomato', 'Zomato Gold', 'IN'],
    ['doordash', 'DashPass', 'US CA AU NZ'],
    ['grubhub', 'Grubhub+', 'US'],
    ['deliveroo', 'Deliveroo Plus', 'GB IE FR IT BE AE SG KW QA'],
    ['justeat', 'Just Eat', 'GB IE IT ES CH'],
    ['glovo', 'Glovo Prime', 'ES IT PT PL RO UA KE NG MA'],
    ['wolt', 'Wolt+', 'FI SE DK NO DE EE LV LT PL CZ HU GR IL JP', 'Wolt', '#00C2E8'],
    ['foodpanda', 'foodpanda pro', 'SG MY PH PK BD HK TH'],
    ['talabat', 'talabat pro', `${GULF} EG JO IQ`, 't', '#FF5A00'],
    ['ifood', 'iFood', 'BR'],
    ['rappi', 'Rappi Pro', `${LATAM} BR`, 'R', '#FF441F'],
    ['hellofresh', 'HelloFresh', 'US CA GB DE AT CH FR NL BE AU NZ SE NO DK IE IT ES'],
  ]),
  ...brands('shop', Travel, [
    ['uber', 'Uber One'],
    ['lyft', 'Lyft Pink', 'US CA'],
    ['grab', 'GrabUnlimited', 'SG MY ID PH TH VN'],
    ['gojek', 'Gojek', 'ID SG'],
    ['careem', 'Careem Plus', 'AE SA JO EG PK QA KW', 'C', '#00E784', '#003B28'],
  ]),
  ...brands('shop', Shopping, [
    ['amazonprime', 'Amazon Prime'],
    ['flipkart', 'Flipkart Black', 'IN'],
    ['walmart', 'Walmart+', 'US'],
    ['target', 'Target Circle 360', 'US'],
    ['costco', 'Costco', 'US CA GB AU JP KR TW MX', 'C', '#E31837'],
    ['mercadolibre', 'Meli+', `${LATAM} BR`, 'M+', '#FFE600', '#2D3277'],
    ['noon', 'noon One', 'AE SA EG', 'noon', '#FEEE00', '#000000'],
    ['coupang', 'Coupang WOW', 'KR', 'W', '#C8102E'],
    ['rakuten', 'Rakuten', 'JP'],
    ['allegro', 'Allegro Smart!', 'PL'],
    ['zalando', 'Zalando Plus', 'DE AT CH NL'],
    ['shopee', 'Shopee', 'SG MY ID PH TH VN TW BR'],
  ]),
  ...brands('shop', Groceries, [
    ['instacart', 'Instacart+', 'US CA'],
    ['tesco', 'Tesco Clubcard Plus', 'GB IE'],
    ['asda', 'Asda Delivery Pass', 'GB'],
    ['carrefour', 'Carrefour', 'FR ES IT BE BR AR AE PL RO'],
    ['bigbasket', 'bbstar', 'IN'],
  ]),

  ...brands('work', Other, [
    ['openai', 'ChatGPT'],
    ['claude', 'Claude'],
    ['googlegemini', 'Gemini'],
    ['perplexity', 'Perplexity'],
    ['githubcopilot', 'GitHub Copilot'],
    ['cursor', 'Cursor'],
    ['midjourney', 'Midjourney', '', 'MJ', '#FFFFFF', '#000000'],
    ['mistralai', 'Mistral'],
    ['elevenlabs', 'ElevenLabs'],
    ['suno', 'Suno'],
    ['replit', 'Replit'],
    ['windsurf', 'Windsurf'],
    ['googleone', 'Google One'],
    ['icloud', 'iCloud+'],
    ['microsoft365', 'Microsoft 365'],
    ['dropbox', 'Dropbox'],
    ['canva', 'Canva'],
    ['adobe', 'Adobe'],
    ['figma', 'Figma'],
    ['autodesk', 'Autodesk'],
    ['linkedin', 'LinkedIn'],
    ['notion', 'Notion'],
    ['github', 'GitHub'],
    ['evernote', 'Evernote'],
    ['todoist', 'Todoist'],
    ['obsidian', 'Obsidian'],
    ['slack', 'Slack'],
    ['zoom', 'Zoom'],
    ['trello', 'Trello'],
    ['asana', 'Asana'],
    ['clickup', 'ClickUp'],
    ['airtable', 'Airtable'],
    ['linear', 'Linear'],
    ['jetbrains', 'JetBrains'],
    ['grammarly', 'Grammarly'],
    ['1password', '1Password'],
    ['lastpass', 'LastPass'],
    ['dashlane', 'Dashlane'],
    ['bitwarden', 'Bitwarden'],
    ['nordvpn', 'NordVPN'],
    ['expressvpn', 'ExpressVPN'],
    ['surfshark', 'Surfshark'],
    ['proton', 'Proton'],
    ['squarespace', 'Squarespace'],
    ['wix', 'Wix'],
    ['wordpress', 'WordPress'],
    ['shopify', 'Shopify'],
    ['quickbooks', 'QuickBooks'],
    ['xero', 'Xero'],
  ]),

  ...brands('social', Fun, [
    ['x', 'X Premium'],
    ['telegram', 'Telegram Premium'],
    ['snapchat', 'Snapchat+'],
    ['discord', 'Discord Nitro'],
    ['playstation', 'PlayStation Plus'],
    ['xbox', 'Xbox Game Pass'],
    ['nintendoswitch', 'Nintendo Switch Online', '!IN'],
    ['steam', 'Steam'],
    ['ea', 'EA Play'],
    ['ubisoft', 'Ubisoft+'],
    ['nvidia', 'GeForce NOW'],
    ['roblox', 'Roblox Premium'],
    ['applearcade', 'Apple Arcade'],
    ['twitch', 'Twitch'],
    ['patreon', 'Patreon'],
    ['substack', 'Substack'],
    ['tinder', 'Tinder'],
    ['bumble', 'Bumble', '', 'b', '#FFC629', '#000000'],
    ['line', 'LINE', 'JP TH TW'],
    ['kakaotalk', 'KakaoTalk', 'KR'],
    ['naver', 'Naver Plus', 'KR'],
  ]),

  everyday('health', 'gym', 'barbell-outline', Health),
  ...brands('health', Health, [
    ['cultfit', 'Cult.fit', 'IN', 'cult', '#000000'],
    ['planetfitness', 'Planet Fitness', 'US CA MX AU', 'PF', '#5C2D91', '#FFF200'],
    ['puregym', 'PureGym', 'GB DK CH', 'PG', '#00BFB3'],
    ['basicfit', 'Basic-Fit', 'NL BE FR ES LU DE', 'BF', '#FF7500'],
    ['mcfit', 'McFIT', 'DE AT IT ES PL', 'McF', '#FFD400', '#000000'],
    ['smartfit', 'Smart Fit', `BR ${LATAM}`, 'SF', '#FFB500', '#000000'],
    ['anytimefitness', 'Anytime Fitness', '', 'AF', '#5B2C86'],
    ['classpass', 'ClassPass', '', 'cp', '#0055FF'],
    ['strava', 'Strava'],
    ['fitbit', 'Fitbit Premium'],
    ['garmin', 'Garmin Connect+'],
    ['peloton', 'Peloton', 'US CA GB DE AU AT'],
    ['whoop', 'WHOOP', '', 'W', '#000000'],
    ['headspace', 'Headspace'],
    ['calm', 'Calm', '', 'Calm', '#3D7DE0'],
  ]),
  ...brands('health', Other, [
    ['duolingo', 'Duolingo'],
    ['babbel', 'Babbel', '', '+B', '#FF6D00'],
    ['coursera', 'Coursera'],
    ['udemy', 'Udemy'],
    ['skillshare', 'Skillshare'],
    ['codecademy', 'Codecademy'],
    ['datacamp', 'DataCamp'],
    ['masterclass', 'MasterClass', '', 'M', '#000000', '#E32652'],
  ]),
  everyday('health', 'school', 'school-outline', Other, Frequency.Quarterly),
  everyday('health', 'childcare', 'happy-outline', Other),

  ...brands('phone', Home, [
    ['jio', 'Jio', 'IN'],
    ['airtel', 'Airtel', 'IN NG KE UG TZ ZM GH'],
    ['vi', 'Vi', 'IN', 'Vi', '#EE2737'],
    ['bsnl', 'BSNL', 'IN', 'BSNL', '#1B4C9C'],
    ['tataplay', 'Tata Play', 'IN', 'TATA', '#E5007D'],
    ['verizon', 'Verizon', 'US'],
    ['tmobile', 'T-Mobile', 'US PL CZ'],
    ['atandt', 'AT&T', 'US MX'],
    ['xfinity', 'Xfinity', 'US', 'xf', '#6138F5'],
    ['spectrum', 'Spectrum', 'US'],
    ['mintmobile', 'Mint Mobile', 'US', 'mint', '#69B34C'],
    ['rogers', 'Rogers', 'CA', 'R', '#DA291C'],
    ['bell', 'Bell', 'CA', 'Bell', '#00549A'],
    ['telus', 'Telus', 'CA', 'T', '#4B286D', '#66CC00'],
    ['ee', 'EE', 'GB', 'EE', '#007B85', '#FFE600'],
    ['o2', 'O2', 'GB DE CZ SK'],
    ['vodafone', 'Vodafone', 'GB DE IT ES IE NL PT GR RO CZ TR EG ZA QA OM GH NZ AU'],
    ['three', 'Three', 'GB IE AT DK SE HK ID', '3', '#000000'],
    ['bt', 'BT', 'GB'],
    ['virginmedia', 'Virgin Media', 'GB IE'],
    ['giffgaff', 'giffgaff', 'GB', 'gg', '#000000'],
    ['deutschetelekom', 'Telekom', 'DE AT HU HR SK GR ME MK'],
    ['orange', 'Orange', 'FR ES PL RO BE SK MA EG SN CI TN JO'],
    ['sfr', 'SFR', 'FR', 'SFR', '#E2001A'],
    ['free', 'Free', 'FR', 'free', '#CD1E25'],
    ['bouygues', 'Bouygues Telecom', 'FR', 'B', '#109DB9'],
    ['movistar', 'Movistar', `ES ${LATAM}`],
    ['tim', 'TIM', 'IT BR', 'TIM', '#004691'],
    ['windtre', 'WINDTRE', 'IT', 'W3', '#FF6A00'],
    ['iliad', 'iliad', 'IT', 'il', '#C8102E'],
    ['kpn', 'KPN', 'NL', 'KPN', '#00A300'],
    ['ziggo', 'Ziggo', 'NL', 'Z', '#F48C00'],
    ['proximus', 'Proximus', 'BE', 'px', '#5C2D91'],
    ['swisscom', 'Swisscom', 'CH', 'sc', '#001155'],
    ['meo', 'MEO', 'PT', 'MEO', '#00A9E0'],
    ['nos', 'NOS', 'PT', 'NOS', '#000000'],
    ['telia', 'Telia', 'SE NO FI DK EE LT', 'T', '#990AE3'],
    ['tele2', 'Tele2', 'SE EE LV LT', 'T2', '#000000'],
    ['telenor', 'Telenor', 'NO SE DK PK'],
    ['elisa', 'Elisa', 'FI EE', 'E', '#0019AF'],
    ['turkcell', 'Turkcell', 'TR', 'T', '#FFC900', '#00539F'],
    ['claro', 'Claro', `BR ${LATAM}`, 'Claro', '#DA291C'],
    ['telcel', 'Telcel', 'MX', 'tel', '#002F87'],
    ['vivobr', 'Vivo', 'BR', 'vivo', '#660099'],
    ['telstra', 'Telstra', 'AU', 'T', '#0D54FF'],
    ['optus', 'Optus', 'AU', 'yes', '#00828E', '#FFD600'],
    ['spark', 'Spark', 'NZ', 'Spk', '#5F259F'],
    ['onenz', 'One NZ', 'NZ', 'One', '#00A551'],
    ['etisalat', 'e& (Etisalat)', 'AE EG', 'e&', '#E00800'],
    ['du', 'du', 'AE', 'du', '#00A9CE'],
    ['stc', 'stc', 'SA BH KW', 'stc', '#4F008C'],
    ['mobily', 'Mobily', 'SA', 'mob', '#00A3E0'],
    ['zain', 'Zain', 'SA KW BH IQ JO', 'zain', '#2B2B2B', '#A4CD39'],
    ['ooredoo', 'Ooredoo', 'QA KW OM TN DZ', 'oo', '#ED1C24'],
    ['mtn', 'MTN', 'ZA NG GH UG CM CI ZM RW', 'MTN', '#FFCB05', '#000000'],
    ['vodacom', 'Vodacom', 'ZA TZ MZ', 'V', '#E60000'],
    ['safaricom', 'Safaricom', 'KE ET', 'Saf', '#4BA82E'],
    ['glo', 'Glo', 'NG GH', 'glo', '#50B651'],
    ['singtel', 'Singtel', 'SG', 'S', '#EE2536'],
    ['starhub', 'StarHub', 'SG', 'SH', '#1ED760', '#000000'],
    ['maxis', 'Maxis', 'MY', 'max', '#40C706'],
    ['celcomdigi', 'CelcomDigi', 'MY', 'CD', '#0072CE'],
    ['globe', 'Globe', 'PH', 'G', '#1F4EA1'],
    ['smartph', 'Smart', 'PH', 'S', '#00B140'],
    ['pldt', 'PLDT', 'PH', 'PLDT', '#D71920'],
    ['telkomsel', 'Telkomsel', 'ID', 'T', '#EC1C24'],
    ['indihome', 'IndiHome', 'ID', 'IH', '#E4002B'],
    ['ais', 'AIS', 'TH', 'AIS', '#B2D234', '#000000'],
    ['true', 'True', 'TH', 'true', '#EE1C25'],
    ['viettel', 'Viettel', 'VN', 'V', '#EE0033'],
    ['docomo', 'NTT Docomo', 'JP', 'd', '#CC0033'],
    ['au', 'au', 'JP', 'au', '#EB5505'],
    ['softbank', 'SoftBank', 'JP', 'SB', '#A5ACB0', '#000000'],
    ['sktelecom', 'SK Telecom', 'KR', 'SKT', '#EA002C'],
    ['kt', 'KT', 'KR', 'KT', '#000000'],
    ['chinamobile', 'China Mobile', 'CN HK', 'CM', '#0085D0'],
    ['chinaunicom', 'China Unicom', 'CN', 'CU', '#E60027'],
    ['jazz', 'Jazz', 'PK', 'Jazz', '#A6192E'],
    ['grameenphone', 'Grameenphone', 'BD', 'GP', '#19AAF8'],
    ['robi', 'Robi', 'BD', 'robi', '#D8232A'],
    ['dialog', 'Dialog', 'LK', 'D', '#A6192E'],
    ['ncell', 'Ncell', 'NP', 'N', '#5C2D91'],
    ['starlink', 'Starlink', '!IN CN', 'SL', '#000000'],
  ]),
  everyday('phone', 'mobile', 'phone-portrait-outline', Home),
  everyday('phone', 'broadband', 'wifi-outline', Home),
  everyday('phone', 'tv', 'tv-outline', Home),

  everyday('home', 'rent', 'home-outline', Home),
  everyday('home', 'electricity', 'flash-outline', Home),
  everyday('home', 'gas', 'flame-outline', Home),
  everyday('home', 'water', 'water-outline', Home),
  everyday('home', 'help', 'person-outline', Home),
  everyday('home', 'society', 'business-outline', Home),
  everyday('home', 'milk', 'cafe-outline', Groceries),
  everyday('home', 'newspaper', 'newspaper-outline', Home),
  everyday('home', 'parking', 'car-outline', Travel),

  everyday('money', 'loan', 'card-outline', Other),
  everyday('money', 'investing', 'trending-up-outline', Other),
  everyday('money', 'insurance', 'shield-outline', Other, Frequency.Yearly),
  everyday('money', 'donation', 'heart-outline', Other),
];

export const SECTION_ORDER: readonly ServiceSection[] = [
  'watch',
  'listen',
  'shop',
  'work',
  'social',
  'health',
  'phone',
  'home',
  'money',
];

/**
 * The twelve on the first page: the names known everywhere, with this country's own streaming
 * service and phone companies in the three places kept for them.
 */
export function popularServices(country: string | null | undefined): readonly Service[] {
  const local = (section: ServiceSection): readonly string[] =>
    SERVICES.filter((s) => s.section === section && s.only && offeredIn(s, country)).map(
      (s) => s.id,
    );
  const [watch = offeredIn(byId('disneyplus'), country) ? 'disneyplus' : 'appletv'] =
    local('watch');
  const [phone = 'mobile', secondPhone = phone === 'mobile' ? 'broadband' : 'mobile'] =
    local('phone');
  return [
    'netflix',
    'spotify',
    watch,
    'youtube',
    'primevideo',
    'openai',
    'icloud',
    'googleone',
    phone,
    secondPhone,
    'rent',
    'electricity',
  ].map(byId);
}

function byId(id: string): Service {
  return SERVICES.find((s) => s.id === id)!;
}

export const serviceNamed = (name: string | null | undefined, labels: Labels): Service | null =>
  choiceNamed(SERVICES, name, labels);
