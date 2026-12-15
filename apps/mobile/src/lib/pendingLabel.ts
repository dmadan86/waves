import { useStrings } from '@/i18n';
import { isWaitingForNetwork } from '@/lib/networkWait';
import { useSync } from '@/sync';

/** The label for an unsent company entry: honest about whether the phone is actually offline. */
export function usePendingLabel(): string {
  const { t } = useStrings();
  const { status } = useSync();
  return isWaitingForNetwork(status) ? t.company.willSend : t.company.sendingNow;
}
