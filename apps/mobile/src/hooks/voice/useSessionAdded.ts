/**
 * This voice session's adds, newest first (the Added tab, "delete the last
 * expense", the thread's summaries). In memory only. Each add's group write is
 * kept by expense id: the saved bar needs it to correct an expense that was
 * picked by "delete the last expense" and then kept.
 */

import { useRef, useState } from 'react';

import type { SavedState } from '@/lib/followUpApply';
import type { AgentExpenseWrite } from '@/lib/voiceAgentPlan';
import { removeAdded, upsertAdded } from '@/lib/voiceSessionAdded';

export function useSessionAdded() {
  const [sessionAdded, setSessionAdded] = useState<SavedState[]>([]);
  const addedWrites = useRef(new Map<string, AgentExpenseWrite>());
  const rememberAdded = (state: SavedState, write?: AgentExpenseWrite | null): void => {
    if (write) addedWrites.current.set(state.id, write);
    setSessionAdded((list) => upsertAdded(list, state));
  };
  const forgetAdded = (event: { name: string; what?: string; id?: string }): void => {
    if (event.name === 'assistant_undo' && event.what === 'expense' && event.id)
      setSessionAdded((list) => removeAdded(list, event.id ?? null));
  };
  return { sessionAdded, addedWrites, rememberAdded, forgetAdded };
}
