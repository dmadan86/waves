import type { Theme } from '@waves/ui';

/**
 * The accent inks company screens use (status, category, chart), all read from the
 * theme so they follow light/dark. Not new tokens: each is an existing one under a
 * name that says what it is for. Never write a hex literal in a company screen.
 */
export function companyInk(theme: Theme) {
  const { color, tint } = theme;
  return {
    green: color.positive,
    greenSoft: color.positiveSoft,
    blue: tint.sky.ink,
    blueSoft: tint.sky.bg,
    violet: tint.lilac.ink,
    violetSoft: tint.lilac.bg,
    amber: color.warning,
    amberSoft: color.warningSoft,
    red: color.negative,
    /** Red for TEXT: the darker token that keeps 4.5:1 on light surfaces. */
    textRed: color.negativeText,
    redSoft: color.negativeSoft,
    muted: color.textMuted,
    /** WhatsApp's own brand green, for its call-to-action only. */
    whatsapp: '#25D366',
  };
}
export type CompanyInk = ReturnType<typeof companyInk>;
