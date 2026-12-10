/**
 * Ask Waves conversation logging, phone side. Fire-and-forget: a call never
 * throws, never blocks the chat, and is skipped when "Help improve Ask" is off,
 * when the phone is offline, or with no session. The text is masked on the
 * phone (`params.ts`) before the call; the server resolves the caller from the
 * JWT, so no profile id is sent, and the chat id is a random per-chat UUID.
 *
 * The RPCs (`waves_ask_log_write`, `waves_ask_log_feedback`) may not exist on
 * every backend yet; a refusal is swallowed like any other failure.
 */

import * as Network from 'expo-network';

import { authedRpc, backendConfigured } from '@/lib/backend';

import type { MaskContext } from './mask';
import { exchangeParams, feedbackParams, legacyRetry, type AskExchange } from './params';
import { askLogEnabled } from './setting';

export type { AskExchange } from './params';

async function mayLog(): Promise<boolean> {
  if (!backendConfigured) return false;
  if (!(await askLogEnabled())) return false;
  try {
    const net = await Network.getNetworkStateAsync();
    return (net.isInternetReachable ?? net.isConnected ?? true) !== false;
  } catch {
    return true;
  }
}

async function send(name: string, args: Record<string, unknown>): Promise<void> {
  try {
    if (!(await mayLog())) return;
    let current: Record<string, unknown> | null = args;
    // At most two retries: one per older-server shape (no p_event_id, an unknown source).
    for (let attempt = 0; current && attempt < 3; attempt++) {
      const { error } = await authedRpc(name, current);
      current = legacyRetry(current, error);
    }
  } catch {
    // Best-effort: a missing RPC, no network or no session is "not logged".
  }
}

/** Log one question and what answered it. Returns at once; the call runs behind. */
export function logAskExchange(e: AskExchange, mask: MaskContext): void {
  let args: Record<string, unknown>;
  try {
    args = exchangeParams(e, mask);
  } catch {
    return;
  }
  void send('waves_ask_log_write', args);
}

/** A thumbs up or down on one answer. Returns at once. */
export function logAskFeedback(chatId: string, turn: number, feedback: 'up' | 'down'): void {
  void send('waves_ask_log_feedback', feedbackParams(chatId, turn, feedback));
}
