/**
 * Whether the mic must wait: the consent sheet is up, or the server agent is on and consent is not
 * loaded yet (no time cap: the sheet would open over a live capture), or the status that decides
 * whether consent is asked is still loading (capped, so an offline open uses the on-device mic).
 */
export function consentHold(input: {
  sheetOpen: boolean;
  agentServerOn: boolean;
  consentReady: boolean;
  statusReady: boolean;
  lastKnownOff: boolean;
  statusWaitOver: boolean;
}): boolean {
  return (
    input.sheetOpen ||
    (input.agentServerOn && !input.consentReady) ||
    (!input.statusReady && !input.lastKnownOff && !input.statusWaitOver)
  );
}
