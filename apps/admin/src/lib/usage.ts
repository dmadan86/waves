/** Share of a column's total, 0 to 100, for the Usage page's bars. */
export function shareOf(value: number, total: number): number {
  return total > 0 ? Math.round((Number(value) / total) * 100) : 0;
}
