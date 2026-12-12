/**
 * The one place that decides whether a person may make a claim PDF. Free for now; pricing, a
 * credit or an ad gate would change this function and nothing else.
 */
export function canMakeClaimPdf(): boolean {
  return true;
}
