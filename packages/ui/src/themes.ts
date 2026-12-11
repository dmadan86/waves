/**
 * The two themes, as data.
 *
 * These used to live inside `theme.tsx` beside the React context that serves
 * them. They are here instead because `theme.tsx` imports `react-native` for
 * `useColorScheme`, and that one import put the palette out of reach of
 * everything that is not a phone — in particular the web client, which has to
 * emit the same colours as CSS custom properties.
 *
 * So this module holds no React and no platform: two frozen objects and the
 * shapes that describe them. `theme.tsx` re-exports all of it, so nothing that
 * imported from `@waves/ui` has to change; the web's token generator imports
 * this file directly (`@waves/ui/themes`) and is therefore reading the very
 * colours the phone renders, not a copy of them that will drift.
 *
 * The light/dark reasoning that used to sit in comments here has moved with the
 * values it explains.
 */

import { gradients, palette, radius, shadow, spacing, typography, type TintName } from './tokens';

export interface TintPair {
  readonly bg: string;
  /** Strong ink (~7:1 on `bg`) — titles, amounts, icons. */
  readonly ink: string;
  /** Quiet ink (~4.6:1 on `bg`) — the subtitle line. Both clear WCAG AA. */
  readonly inkMuted: string;
}

interface ShadowSpec {
  readonly shadowColor: string;
  readonly shadowOpacity: number;
  readonly shadowRadius: number;
  readonly shadowOffset: { readonly width: number; readonly height: number };
  readonly elevation: number;
}

export interface Theme {
  readonly scheme: 'light' | 'dark';
  readonly color: {
    readonly bg: string;
    readonly surface: string;
    readonly surfaceMuted: string;
    readonly border: string;
    readonly text: string;
    readonly textMuted: string;
    readonly textFaint: string;
    readonly brand: string;
    readonly brandPressed: string;
    readonly brandSoft: string;
    readonly onBrand: string;
    /** The fill of a primary button: the brand violet, so every action button
        is one colour. */
    readonly buttonPrimary: string;
    readonly buttonPrimaryPressed: string;
    readonly onButtonPrimary: string;
    /** White in both themes: ink or icon on a photo, a black camera view or any fill that does
        not change with the theme. `onBrand` is navy in dark mode, so it is not this. */
    readonly fixedWhite: string;
    /** The navy of a selected pill or segment. Not an action button. */
    readonly selectedFill: string;
    readonly onSelectedFill: string;
    /** The bar a skeleton placeholder is painted in — a shade off the surface it sits on. */
    readonly skeleton: string;
    /** Semantic money colours — see tokens.ts. */
    readonly positive: string;
    readonly positiveSoft: string;
    readonly negative: string;
    /** Negative as TEXT on a light surface: the fill colour is under 4.5:1 on white. */
    readonly negativeText: string;
    readonly negativeSoft: string;
    /** Money YOU OWE: a calm amber, never the red of `negative`. Red is for errors, failed sync, overdue and delete. `oweText` is the 4.5:1 text ink. */
    readonly owe: string;
    readonly oweText: string;
    readonly oweSoft: string;
    /** A signed income amount in a ledger row (green) and an expense one (red), as text. */
    readonly incomeText: string;
    readonly expenseText: string;
    readonly warning: string;
    readonly warningSoft: string;
    /** The warm wash, border and accent of the chosen row in a picker (space switcher). */
    readonly pickedSoft: string;
    readonly pickedBorder: string;
    readonly pickedAccent: string;
    readonly onPickedAccent: string;
  };
  readonly gradient: {
    /** Stops for the brand wash, in paint order. */
    readonly brand: readonly string[];
    /** A second, blue wash for the paired action tile. */
    readonly accent: readonly string[];
    /** Green wash for a balance in your favour. */
    readonly positive: readonly string[];
    /** Warm amber wash for a balance you owe. */
    readonly owe: readonly string[];
  };
  readonly tint: Readonly<Record<TintName, TintPair>>;
  readonly radius: Readonly<Record<keyof typeof radius, number>>;
  readonly spacing: typeof spacing;
  readonly typography: Readonly<
    Record<
      keyof typeof typography,
      {
        readonly fontSize: number;
        readonly lineHeight: number;
        readonly fontWeight: '400' | '500' | '600' | '700';
      }
    >
  >;
  readonly shadow: Readonly<Record<keyof typeof shadow, ShadowSpec>>;
  /** True inside `ScenicTheme`: the pre-redesign look of the personal social screens. */
  readonly scenic?: boolean;
}

const lightTints: Record<TintName, TintPair> = {
  lilac: { bg: palette.lilac, ink: palette.lilacInk, inkMuted: palette.lilacInkMuted },
  pink: { bg: palette.pink, ink: palette.pinkInk, inkMuted: palette.pinkInkMuted },
  mint: { bg: palette.mint, ink: palette.mintInk, inkMuted: palette.mintInkMuted },
  peach: { bg: palette.peach, ink: palette.peachInk, inkMuted: palette.peachInkMuted },
  sky: { bg: palette.sky, ink: palette.skyInk, inkMuted: palette.skyInkMuted },
  coral: { bg: palette.coral, ink: palette.coralInk, inkMuted: palette.coralInkMuted },
};

/** Dark keeps the same hues, dropped in luminance so they stay recognisable. */
const darkTints: Record<TintName, TintPair> = {
  lilac: { bg: '#2E2A57', ink: '#C9C2FF', inkMuted: '#9993CB' },
  pink: { bg: '#4A2A31', ink: '#FFC2CA', inkMuted: '#C59199' },
  mint: { bg: '#26306B', ink: '#C7CEFF', inkMuted: '#9AA1DC' },
  peach: { bg: '#463020', ink: '#F7CFA2', inkMuted: '#BB9976' },
  sky: { bg: '#1B3A52', ink: '#AFD8F7', inkMuted: '#81A7C4' },
  coral: { bg: '#4C2A28', ink: '#FFB3AE', inkMuted: '#CF8E8A' },
};

export const lightTheme: Theme = {
  scheme: 'light',
  color: {
    bg: palette.lavender,
    surface: palette.white,
    surfaceMuted: palette.brand50,
    border: palette.ink100,
    text: palette.ink900,
    // One rung darker than the ramp's midtones: ink400 muted / ink300 faint
    // read at ~3.7:1 and ~2.1:1 on the lavender canvas. ink500 clears 6:1 and
    // ink400 clears 3:1, so muted body text and faint UI marks both pass AA.
    textMuted: palette.ink500,
    textFaint: palette.ink400,
    brand: '#0A66C2',
    brandPressed: '#004182',
    brandSoft: '#E8F3FF',
    onBrand: palette.white,
    buttonPrimary: '#0A66C2',
    buttonPrimaryPressed: '#004182',
    onButtonPrimary: palette.white,
    fixedWhite: palette.white,
    selectedFill: '#181818',
    onSelectedFill: palette.white,
    skeleton: palette.ink200,
    positive: palette.positive,
    positiveSoft: palette.mint,
    negative: palette.negative,
    negativeText: '#BE1E3C',
    negativeSoft: palette.pink,
    owe: '#C2570C',
    oweText: '#9A4308',
    oweSoft: '#FDEBD3',
    incomeText: '#0F7A4B',
    expenseText: '#C8283E',
    warning: palette.warning,
    warningSoft: palette.peach,
    pickedSoft: '#FFF3E4',
    pickedBorder: '#F6C98F',
    pickedAccent: '#E8770E',
    onPickedAccent: '#1F1308',
  },
  gradient: {
    brand: gradients.light,
    accent: gradients.accentLight,
    positive: gradients.positiveLight,
    owe: gradients.oweLight,
  },
  tint: lightTints,
  radius,
  spacing,
  typography,
  shadow,
};

export const darkTheme: Theme = {
  ...lightTheme,
  scheme: 'dark',
  color: {
    bg: palette.night900,
    surface: palette.night800,
    surfaceMuted: palette.night700,
    border: palette.night600,
    text: '#F4F3FF',
    textMuted: '#9E9EB8',
    textFaint: '#8A8AA3',
    brand: '#70B5F9',
    brandPressed: '#378FE9',
    brandSoft: '#14304D',
    // White on #70B5F9 is only ~2:1, so dark ink sits on the light dark-mode brand.
    onBrand: '#0B1F33',
    buttonPrimary: '#0A66C2',
    buttonPrimaryPressed: '#004182',
    onButtonPrimary: palette.white,
    fixedWhite: palette.white,
    selectedFill: '#181818',
    onSelectedFill: palette.white,
    skeleton: palette.night600,
    positive: '#60A5FA',
    positiveSoft: '#17325C',
    negative: '#FF7088',
    negativeText: '#FF7088',
    negativeSoft: '#4A2A31',
    owe: '#F2B36B',
    oweText: '#F2B36B',
    oweSoft: '#3F2D1C',
    incomeText: '#4ADE9A',
    expenseText: '#FF7088',
    warning: '#E8A54B',
    warningSoft: '#463020',
    pickedSoft: '#3A2A1B',
    pickedBorder: '#7A5428',
    pickedAccent: '#F2923A',
    onPickedAccent: '#1F1308',
  },
  gradient: {
    brand: gradients.dark,
    accent: gradients.accentDark,
    positive: gradients.positiveDark,
    owe: gradients.oweDark,
  },
  tint: darkTints,
};
