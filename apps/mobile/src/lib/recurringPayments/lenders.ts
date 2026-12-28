/**
 * What the loan and investment pickers offer: the kinds the app already understands, and the
 * banks, lenders, brokers and exchanges people have them with, for every country.
 */

import type { InvestmentType, LoanKind } from '@waves/core';

import {
  brandChoice,
  choiceNamed,
  iconChoice,
  type BrandRow,
  type Choice,
  type ServiceMark,
} from './marks';

export type LoanChoiceId = Exclude<LoanKind, 'other'> | 'friend';

/** Loans by what they are for; 'friend' is money between two people, with no instalments. */
export const LOAN_CHOICES: readonly (Choice & { readonly id: LoanChoiceId })[] = (
  [
    ['home', 'home-outline'],
    ['vehicle', 'car-outline'],
    ['education', 'school-outline'],
    ['personal', 'wallet-outline'],
    ['business', 'briefcase-outline'],
    ['gold', 'diamond-outline'],
    ['friend', 'people-outline'],
  ] as const
).map(([id, icon]) => ({ ...iconChoice(id, icon), id }));

const LENDER_ROWS: readonly BrandRow[] = [
  ['sbi', 'SBI', 'IN', 'SBI', '#280071'],
  ['hdfcbank', 'HDFC Bank', 'IN'],
  ['icicibank', 'ICICI Bank', 'IN'],
  ['axisbank', 'Axis Bank', 'IN'],
  ['kotak', 'Kotak Mahindra Bank', 'IN', 'K', '#ED1C24'],
  ['pnb', 'Punjab National Bank', 'IN', 'PNB', '#A20E37', '#FBBC09'],
  ['bankofbaroda', 'Bank of Baroda', 'IN', 'BoB', '#F15A29'],
  ['canarabank', 'Canara Bank', 'IN', 'CB', '#0091D0', '#FFE600'],
  ['bajajfinserv', 'Bajaj Finserv', 'IN', 'B', '#003DA6'],
  ['muthoot', 'Muthoot Finance', 'IN', 'MF', '#C8102E'],
  ['chase', 'Chase', 'US'],
  ['bankofamerica', 'Bank of America', 'US'],
  ['wellsfargo', 'Wells Fargo', 'US'],
  ['citi', 'Citi', 'US SG HK AE', 'citi', '#003B70'],
  ['capitalone', 'Capital One', 'US CA', 'C1', '#004977'],
  ['rocketmortgage', 'Rocket Mortgage', 'US', 'R', '#DE3341'],
  ['sofi', 'SoFi', 'US', 'SoFi', '#00A2C7'],
  ['discover', 'Discover', 'US'],
  ['affirm', 'Affirm', 'US CA', 'a', '#4A4AF4'],
  ['rbc', 'RBC', 'CA', 'RBC', '#0051A5', '#FFD200'],
  ['td', 'TD', 'CA US', 'TD', '#008A00'],
  ['scotiabank', 'Scotiabank', 'CA CL PE', 'S', '#EC111A'],
  ['bmo', 'BMO', 'CA US', 'BMO', '#0079C1'],
  ['cibc', 'CIBC', 'CA', 'CIBC', '#C41F3E'],
  ['barclays', 'Barclays', 'GB'],
  ['lloyds', 'Lloyds Bank', 'GB', 'L', '#006A4D'],
  ['natwest', 'NatWest', 'GB', 'NW', '#5A287D'],
  ['nationwide', 'Nationwide', 'GB', 'N', '#011546'],
  ['halifax', 'Halifax', 'GB', 'X', '#005EB8'],
  ['monzo', 'Monzo', 'GB'],
  ['starlingbank', 'Starling Bank', 'GB'],
  ['aib', 'AIB', 'IE', 'AIB', '#7F2B7B'],
  ['bankofireland', 'Bank of Ireland', 'IE', 'BoI', '#0000FF'],
  ['sparkasse', 'Sparkasse', 'DE AT'],
  ['deutschebank', 'Deutsche Bank', 'DE'],
  ['commerzbank', 'Commerzbank', 'DE'],
  ['ing', 'ING', 'NL DE BE PL ES IT RO AU TR', 'ING', '#FF6200'],
  ['n26', 'N26', 'DE AT FR ES IT'],
  ['erste', 'Erste Bank', 'AT CZ SK HU RO HR RS', 'E', '#2870ED'],
  ['ubs', 'UBS', 'CH', 'UBS', '#EC0000'],
  ['bnpparibas', 'BNP Paribas', 'FR BE IT PL', 'BNP', '#00915A'],
  ['creditagricole', 'Crédit Agricole', 'FR IT PL', 'CA', '#007D8F'],
  ['societegenerale', 'Société Générale', 'FR', 'SG', '#E60028'],
  ['santander', 'Santander', 'ES GB PT PL DE BR MX AR CL UY US', 'S', '#EC0000'],
  ['bbva', 'BBVA', 'ES MX AR CO PE UY TR', 'BBVA', '#072146'],
  ['caixabank', 'CaixaBank', 'ES'],
  ['intesasanpaolo', 'Intesa Sanpaolo', 'IT', 'IS', '#00843D'],
  ['unicredit', 'UniCredit', 'IT DE AT HU RO CZ BG HR', 'UC', '#E2001A'],
  ['cgd', 'Caixa Geral de Depósitos', 'PT', 'CGD', '#0071CE'],
  ['rabobank', 'Rabobank', 'NL', 'R', '#000099', '#FF6600'],
  ['abnamro', 'ABN AMRO', 'NL', 'ABN', '#004C4C', '#FFD200'],
  ['kbc', 'KBC', 'BE CZ SK HU BG', 'KBC', '#003665'],
  ['swedbank', 'Swedbank', 'SE EE LV LT', 'S', '#EE7023'],
  ['seb', 'SEB', 'SE EE LV LT', 'SEB', '#000000'],
  ['nordea', 'Nordea', 'SE NO DK FI', 'N', '#0000A0'],
  ['dnb', 'DNB', 'NO', 'DNB', '#007272'],
  ['danskebank', 'Danske Bank', 'DK SE NO FI', 'DB', '#003755'],
  ['pkobp', 'PKO Bank Polski', 'PL', 'PKO', '#004C9A'],
  ['garanti', 'Garanti BBVA', 'TR', 'G', '#00854A'],
  ['isbank', 'İşbank', 'TR', 'İŞ', '#1C3E94'],
  ['commbank', 'CommBank', 'AU', 'CBA', '#FFCC00', '#000000'],
  ['westpac', 'Westpac', 'AU NZ', 'W', '#DA1710'],
  ['anz', 'ANZ', 'AU NZ', 'ANZ', '#004165'],
  ['nab', 'NAB', 'AU', 'nab', '#C20000'],
  ['asb', 'ASB', 'NZ', 'ASB', '#FFCC00', '#000000'],
  ['kiwibank', 'Kiwibank', 'NZ', 'K', '#6CB33E'],
  ['nubank', 'Nubank', 'BR MX CO'],
  ['itau', 'Itaú', 'BR CL UY PY', 'itaú', '#EC7000'],
  ['bradesco', 'Bradesco', 'BR', 'B', '#CC092F'],
  ['bancodobrasil', 'Banco do Brasil', 'BR', 'BB', '#FCFC30', '#003DA5'],
  ['caixa', 'Caixa', 'BR', 'CX', '#0070AF'],
  ['banorte', 'Banorte', 'MX', 'B', '#EB0029'],
  ['bancolombia', 'Bancolombia', 'CO', 'BC', '#FDDA24', '#000000'],
  ['mercadopago', 'Mercado Pago', 'AR BR MX CL CO UY PE'],
  ['emiratesnbd', 'Emirates NBD', 'AE SA EG', 'ENBD', '#072447'],
  ['fab', 'First Abu Dhabi Bank', 'AE', 'FAB', '#0A2FF1'],
  ['adcb', 'ADCB', 'AE', 'ADCB', '#ED1C24'],
  ['alrajhi', 'Al Rajhi Bank', 'SA KW JO MY', 'AR', '#221AFB'],
  ['snb', 'SNB AlAhli', 'SA', 'SNB', '#00693C'],
  ['qnb', 'QNB', 'QA EG TR', 'QNB', '#870051'],
  ['kfh', 'Kuwait Finance House', 'KW BH', 'KFH', '#0C8A43'],
  ['bankmuscat', 'Bank Muscat', 'OM', 'BM', '#E2231A'],
  ['tabby', 'Tabby', 'AE SA KW', 'tabby', '#3BFFC1', '#000000'],
  ['tamara', 'Tamara', 'AE SA', 'tm', '#F6C8A8', '#000000'],
  ['cib', 'CIB', 'EG', 'CIB', '#00529B'],
  ['standardbank', 'Standard Bank', 'ZA', 'SB', '#0033A1'],
  ['fnb', 'FNB', 'ZA BW NA ZM', 'FNB', '#00A7A7'],
  ['absa', 'Absa', 'ZA KE GH UG TZ ZM', 'absa', '#AF144B'],
  ['capitec', 'Capitec', 'ZA', 'C', '#00547D'],
  ['nedbank', 'Nedbank', 'ZA', 'N', '#00633E'],
  ['equity', 'Equity Bank', 'KE UG TZ RW', 'EQ', '#A32A29'],
  ['kcb', 'KCB', 'KE UG TZ RW', 'KCB', '#0072BC'],
  ['gtbank', 'GTBank', 'NG GH KE', 'GT', '#E04403'],
  ['accessbank', 'Access Bank', 'NG GH', 'A', '#EE7E01'],
  ['dbs', 'DBS', 'SG HK IN ID TW', 'DBS', '#000000', '#FF3333'],
  ['ocbc', 'OCBC', 'SG MY ID', 'OCBC', '#ED1C24'],
  ['uob', 'UOB', 'SG MY TH ID VN', 'UOB', '#005EB8'],
  ['maybank', 'Maybank', 'MY SG ID PH', 'M', '#FFC83D', '#000000'],
  ['cimb', 'CIMB', 'MY SG ID TH', 'CIMB', '#ED1D24'],
  ['bca', 'BCA', 'ID', 'BCA', '#0060AF'],
  ['bri', 'BRI', 'ID', 'BRI', '#00529C'],
  ['mandiri', 'Bank Mandiri', 'ID', 'M', '#003D79', '#FFB700'],
  ['bdo', 'BDO', 'PH', 'BDO', '#0B2972', '#FFCC00'],
  ['bpi', 'BPI', 'PH', 'BPI', '#B11116'],
  ['kasikorn', 'KBank', 'TH', 'K', '#138F2D'],
  ['scbth', 'SCB', 'TH', 'SCB', '#4E2E7F'],
  ['vietcombank', 'Vietcombank', 'VN', 'VCB', '#006B3F'],
  ['mufg', 'MUFG Bank', 'JP', 'MU', '#E60000'],
  ['smbc', 'SMBC', 'JP', 'SMBC', '#004831', '#C4D700'],
  ['mizuho', 'Mizuho', 'JP', 'MZ', '#0B1F8F'],
  ['kbkookmin', 'KB Kookmin Bank', 'KR', 'KB', '#FFBC00', '#60584C'],
  ['shinhan', 'Shinhan Bank', 'KR VN', 'SH', '#0046FF'],
  ['kakaobank', 'KakaoBank', 'KR', 'B', '#FFE300', '#000000'],
  ['icbc', 'ICBC', 'CN', 'ICBC', '#C7000B'],
  ['ccb', 'China Construction Bank', 'CN', 'CCB', '#003B8F'],
  ['bankofchina', 'Bank of China', 'CN HK', 'BOC', '#A71E32'],
  ['hangseng', 'Hang Seng Bank', 'HK', 'HS', '#00864B'],
  ['hbl', 'HBL', 'PK', 'HBL', '#008269'],
  ['bracbank', 'BRAC Bank', 'BD', 'BRAC', '#0066B3'],
  ['commercialbanklk', 'Commercial Bank of Ceylon', 'LK', 'CBC', '#0067B1'],
  ['hsbc', 'HSBC', 'GB HK SG AE IN AU US CA MX EG MY CN'],
  ['revolut', 'Revolut', 'GB IE FR DE ES IT PT NL BE PL RO LT LV EE GR CZ HU SE DK NO FI'],
  ['americanexpress', 'American Express'],
  ['klarna', 'Klarna', 'SE NO DK FI DE AT CH NL BE FR ES IT GB IE US CA AU NZ PL'],
  ['afterpay', 'Afterpay', 'AU NZ US CA'],
  ['paypal', 'PayPal', 'US GB DE FR IT ES AU'],
  ['toyota', 'Toyota Finance'],
  ['volkswagen', 'Volkswagen Finance'],
  ['bmw', 'BMW Finance'],
  ['mercedes', 'Mercedes-Benz Finance'],
  ['ford', 'Ford Credit'],
  ['honda', 'Honda Finance'],
  ['hyundai', 'Hyundai Finance'],
  ['tesla', 'Tesla'],
];
export const LENDERS: readonly Choice[] = LENDER_ROWS.map(brandChoice);

export interface Platform extends Choice {
  /** What is usually held there, so the form starts on it. */
  readonly type: InvestmentType;
}

const platforms = (type: InvestmentType, rows: readonly BrandRow[]): readonly Platform[] =>
  rows.map((row) => ({ ...brandChoice(row), type }));

export const PLATFORMS: readonly Platform[] = [
  ...platforms('stocks', [
    ['zerodha', 'Zerodha', 'IN'],
    ['groww', 'Groww', 'IN', 'G', '#00D09C'],
    ['upstox', 'Upstox', 'IN', 'up', '#5A298B'],
    ['angelone', 'Angel One', 'IN', 'A1', '#1B4DDB'],
    ['robinhood', 'Robinhood', 'US GB'],
    ['webull', 'Webull', 'US CA GB AU SG JP HK', 'W', '#0050FF'],
    ['wealthsimple', 'Wealthsimple', 'CA', 'W', '#32302F'],
    ['questrade', 'Questrade', 'CA', 'Q', '#00A651'],
    ['trading212', 'Trading 212', 'GB DE FR ES IT NL PL RO CZ BG IE', '212', '#00A7E1'],
    ['freetrade', 'Freetrade', 'GB', 'F', '#FF4C6A'],
    ['traderepublic', 'Trade Republic', 'DE AT FR ES IT NL BE IE PT FI', 'TR', '#000000'],
    ['scalable', 'Scalable Capital', 'DE AT FR ES IT NL', 'SC', '#28EBCF', '#000000'],
    ['degiro', 'DEGIRO', 'NL DE FR ES IT PT IE DK SE FI PL CZ GR AT CH', 'DG', '#009FDF'],
    ['avanza', 'Avanza', 'SE', 'A', '#00C281'],
    ['nordnet', 'Nordnet', 'SE NO DK FI', 'N', '#00C8D7', '#000000'],
    ['commsec', 'CommSec', 'AU', 'CS', '#FFCC00', '#000000'],
    ['stake', 'Stake', 'AU NZ', 'S', '#000000'],
    ['sharesies', 'Sharesies', 'NZ AU', 'S', '#FF1C78'],
    ['xpinc', 'XP', 'BR', 'XP', '#000000', '#FFB500'],
    ['gbm', 'GBM', 'MX', 'GBM', '#000000'],
    ['tigerbrokers', 'Tiger Brokers', 'SG AU NZ HK', 'T', '#FFE000', '#000000'],
    ['futu', 'moomoo', 'HK SG US AU JP MY CA', 'moo', '#FF6900'],
    ['rakutensec', 'Rakuten Securities', 'JP', 'R', '#BF0000'],
    ['sbisec', 'SBI Securities', 'JP', 'SBI', '#0072BC'],
    ['toss', 'Toss Securities', 'KR', 'toss', '#0064FF'],
    ['easyequities', 'EasyEquities', 'ZA', 'EE', '#0098DB'],
    ['bamboo', 'Bamboo', 'NG GH', 'B', '#00B37A'],
    ['stockbit', 'Stockbit', 'ID', 'SB', '#00AB6B'],
    ['interactivebrokers', 'Interactive Brokers', '', 'IB', '#D81222'],
    ['etoro', 'eToro', '!IN CN JP', 'eT', '#13C636'],
  ]),
  ...platforms('fund', [
    ['vanguard', 'Vanguard', 'US GB', 'V', '#96151D'],
    ['fidelity', 'Fidelity', 'US CA GB', 'F', '#368727'],
    ['schwab', 'Charles Schwab', 'US', 'CS', '#00A0DF'],
    ['acorns', 'Acorns', 'US', 'ac', '#74C947'],
    ['nutmeg', 'Nutmeg', 'GB', 'N', '#1B1B3A'],
    ['hl', 'Hargreaves Lansdown', 'GB', 'HL', '#292B7D'],
    ['stashaway', 'StashAway', 'SG MY HK TH AE', 'SA', '#00A7B5'],
    ['endowus', 'Endowus', 'SG HK', 'E', '#0E3B5C'],
    ['sarwa', 'Sarwa', 'AE SA', 'S', '#0B1F3F'],
    ['bibit', 'Bibit', 'ID', 'b', '#00AB6B'],
  ]),
  ...platforms('crypto', [
    ['coinbase', 'Coinbase', '!IN CN'],
    ['binance', 'Binance', '!US CN GB CA'],
    ['kraken', 'Kraken', '!IN CN JP', 'K', '#7132F5'],
    ['coindcx', 'CoinDCX', 'IN', 'DCX', '#0A3CFF'],
    ['bitso', 'Bitso', 'MX AR BR CO', 'B', '#000000'],
    ['luno', 'Luno', 'ZA NG MY ID', 'L', '#0F2FC6'],
    ['upbit', 'Upbit', 'KR', 'UP', '#093687'],
  ]),
];

/** The lender a loan is with, or the kind of loan it is; null when neither is known. */
export function loanMark(loan: {
  readonly counterpart: string;
  readonly kind?: 'friend' | 'bank';
  readonly loanType?: LoanKind;
}): ServiceMark | null {
  const lender = choiceNamed(LENDERS, loan.counterpart, {});
  if (lender) return lender.mark;
  const id = loan.kind === 'bank' || loan.loanType ? loan.loanType : 'friend';
  return LOAN_CHOICES.find((c) => c.id === id)?.mark ?? null;
}

export const platformNamed = (name: string): Platform | null => choiceNamed(PLATFORMS, name, {});
