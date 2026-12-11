/**
 * The consent button's controller. Pure.
 *
 * `press()` is the only thing that ever calls `send`: nothing leaves the phone
 * unless the person taps. While a send is in flight a press is ignored (the
 * busy lock), and once a report is through further presses are ignored too:
 * one report per failure. A failed send can be tried again.
 */

export type SendOutcome = 'received' | 'duplicate' | 'rate' | 'too_large' | 'failed';
export type ReportState = 'idle' | 'sending' | 'sent' | 'failed';
export type ToastKind = 'sent' | 'duplicate' | 'rate' | 'failed';

export function toastFor(outcome: SendOutcome): ToastKind {
  switch (outcome) {
    case 'received':
      return 'sent';
    case 'duplicate':
      return 'duplicate';
    case 'rate':
      return 'rate';
    default:
      return 'failed';
  }
}

export interface ReportFlow {
  state(): ReportState;
  /** Send once. Resolves to the toast to show, or null when the press was ignored. */
  press(): Promise<ToastKind | null>;
}

export function createReportFlow(deps: {
  send: () => Promise<SendOutcome>;
  onChange?: (state: ReportState) => void;
}): ReportFlow {
  let state: ReportState = 'idle';
  const set = (next: ReportState): void => {
    state = next;
    deps.onChange?.(next);
  };
  return {
    state: () => state,
    async press() {
      if (state === 'sending' || state === 'sent') return null;
      set('sending');
      let outcome: SendOutcome;
      try {
        outcome = await deps.send();
      } catch {
        outcome = 'failed';
      }
      set(outcome === 'received' || outcome === 'duplicate' ? 'sent' : 'failed');
      return toastFor(outcome);
    },
  };
}
