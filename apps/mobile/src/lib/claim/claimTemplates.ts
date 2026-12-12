/**
 * The claim PDF templates on offer. One function decides which a person may use, so a paid
 * "custom template" can be added later without touching a screen. All three are free for now.
 */
export const CLAIM_TEMPLATE_IDS = ['classic', 'compact', 'modern'] as const;
export type ClaimTemplateId = (typeof CLAIM_TEMPLATE_IDS)[number];
export const DEFAULT_CLAIM_TEMPLATE: ClaimTemplateId = 'classic';

export function isClaimTemplateId(value: unknown): value is ClaimTemplateId {
  return typeof value === 'string' && (CLAIM_TEMPLATE_IDS as readonly string[]).includes(value);
}

/** `plan` is unused today; it is the seam where a paid tier would add custom templates. */
export function availableClaimTemplates(_plan?: string | null): readonly ClaimTemplateId[] {
  return CLAIM_TEMPLATE_IDS;
}

/** A company's default always wins over what the employee picked; then the pick; then Classic. */
export function resolveClaimTemplate(input: {
  companyDefault?: string | null;
  mine?: string | null;
}): ClaimTemplateId {
  if (isClaimTemplateId(input.companyDefault)) return input.companyDefault;
  if (isClaimTemplateId(input.mine)) return input.mine;
  return DEFAULT_CLAIM_TEMPLATE;
}
