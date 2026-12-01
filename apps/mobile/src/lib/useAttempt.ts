import { useToast } from '@/lib/toast';
import { useStrings } from '@/i18n';
import { friendlyError } from '@/lib/errors';

/** Runs a write nobody awaits: a failure says so in a toast, never looks like a save. */
export function useAttempt(context: string): (work: Promise<unknown>) => void {
  const toast = useToast();
  const { t } = useStrings();
  return (work) =>
    void work.catch((caught) =>
      toast.show(friendlyError(caught, t.couldNotSave, context), 'negative'),
    );
}
