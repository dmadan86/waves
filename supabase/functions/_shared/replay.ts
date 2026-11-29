/** True when a retried mutation id carries a different expense than the one already stored. */
export function replayDiffers(
  stored: { amount: unknown; description: unknown },
  sent: { amount: string; description: string },
): boolean {
  return String(stored.amount) !== sent.amount || stored.description !== sent.description;
}
