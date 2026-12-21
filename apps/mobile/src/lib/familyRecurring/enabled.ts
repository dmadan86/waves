import { useFlagEnabled } from '@/lib/flags';

/** Phone-side money for Family spaces (F4 owns the flag; absent or off means today's behaviour). */
export const useSharedE2eeMoneyEnabled = (): boolean => useFlagEnabled('shared_e2ee_money');
