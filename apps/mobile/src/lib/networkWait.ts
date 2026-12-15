/** "Will send when online" is only true offline (or on a blocked connection); otherwise the save is on its way. */
export function isWaitingForNetwork(status: string): boolean {
  return status === 'offline' || status === 'metered';
}
