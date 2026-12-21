/**
 * Hold-to-talk on the bar's mic, without leaving the screen: the rules that need
 * no microphone, so they can be tested alone.
 */

export type HoldPlan = 'overlay' | 'screen';

/**
 * Hold on the spot, or open the voice screen. Anything that needs a question
 * asked (first-run consent, the mic permission) or is not known yet goes to the
 * screen, where those flows already live.
 */
export function holdPlan(input: {
  recognition: boolean;
  micGranted: boolean;
  statusReady: boolean;
  consentReady: boolean;
  agentServerOn: boolean;
  consent: 'needed' | 'granted' | 'revoked';
}): HoldPlan {
  if (!input.recognition || !input.micGranted) return 'screen';
  if (!input.statusReady || !input.consentReady) return 'screen';
  // The same condition under which /voice shows its consent sheet.
  if (input.agentServerOn && input.consent === 'needed') return 'screen';
  return 'overlay';
}

/** "0:03" */
export function formatHoldTime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}
