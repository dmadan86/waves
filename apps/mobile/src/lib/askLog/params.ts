/**
 * The Ask log's RPC arguments, built (and masked) on the phone. Pure, so what
 * leaves the phone is testable: the question and any AI reply are masked here,
 * before anything is sent, and the chat id is the chat's own random id.
 */

import type { AskIntent, AskSource } from '@/lib/ask/types';

import { maskAskText, type MaskContext } from './mask';

export interface AskExchange {
  /** The chat's random UUID (never the profile id). */
  chatId: string;
  turn: number;
  /** As typed or as the chip read; masked before sending. */
  question: string;
  /** The chip's id when the question was a tap. */
  chip: string | null;
  intent: AskIntent | null;
  source: AskSource;
  /** The card kind shown (`total`, `donut`, ...), when there was one. */
  answerKind: string | null;
  /** The model's reply text, for an AI answer; masked before sending. */
  aiReply: string | null;
  plan: 'free' | 'pro';
  locale: string;
  appVersion: string;
  /**
   * The id the question was sent to `spending-ask` with, so the server can put
   * what it charged on the same row. Null for a turn the phone answered.
   */
  eventId?: string | null;
}

/** The sources every server version accepts; a newer one is retried as `phone` on an old server. */
export const LEGACY_SOURCES: readonly string[] = ['chip', 'phone', 'ai', 'pro_prompt', 'no_match'];

/** Long enough for any real question; a paste is cut, not sent whole. */
const MAX_TEXT = 500;
const MAX_REPLY = 2000;

export function exchangeParams(e: AskExchange, mask: MaskContext): Record<string, unknown> {
  return {
    p_chat_id: e.chatId,
    p_turn: e.turn,
    p_question: maskAskText(e.question, mask).slice(0, MAX_TEXT),
    p_chip: e.chip,
    p_intent: e.intent,
    p_source: e.source,
    p_answer_kind: e.answerKind,
    p_ai_reply: e.aiReply === null ? null : maskAskText(e.aiReply, mask).slice(0, MAX_REPLY),
    p_plan: e.plan,
    p_locale: e.locale,
    p_app_version: e.appVersion,
    ...(e.eventId ? { p_event_id: e.eventId } : {}),
  };
}

type RpcError = { message?: string; code?: string } | null;

/**
 * The arguments to retry with when an older server refused these, or null to
 * give up. Two shapes of "older": no `p_event_id` parameter (PostgREST cannot
 * find the function with that signature, PGRST202), and a source it does not
 * know yet ('action', 'export'), which it refuses as an invalid parameter.
 */
export function legacyRetry(
  args: Record<string, unknown>,
  error: RpcError,
): Record<string, unknown> | null {
  if (!error) return null;
  const message = error.message ?? '';
  if (
    'p_event_id' in args &&
    (error.code === 'PGRST202' ||
      /p_event_id|schema cache|could not find the function/i.test(message))
  ) {
    const { p_event_id: _dropped, ...rest } = args;
    return rest;
  }
  if (
    typeof args.p_source === 'string' &&
    !LEGACY_SOURCES.includes(args.p_source) &&
    (error.code === '22023' || /unknown source|ask_log_source_known/i.test(message))
  )
    return { ...args, p_source: 'phone' };
  return null;
}

export function feedbackParams(
  chatId: string,
  turn: number,
  feedback: 'up' | 'down',
): Record<string, unknown> {
  return { p_chat_id: chatId, p_turn: turn, p_feedback: feedback };
}
