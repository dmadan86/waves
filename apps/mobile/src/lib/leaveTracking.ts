/**
 * Leave that starts before the type's tracking day can never be approved (nothing has accrued yet),
 * unless the owner lets leave go over balance. The form refuses it up front, with the date.
 */
export function startsBeforeTracking(
  type: { readonly startsOn: string; readonly allowOverdraw: boolean },
  startDay: string,
): boolean {
  return !type.allowOverdraw && !!type.startsOn && startDay < type.startsOn;
}
