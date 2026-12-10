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
}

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
  };
}

export function feedbackParams(
  chatId: string,
  turn: number,
  feedback: 'up' | 'down',
): Record<string, unknown> {
  return { p_chat_id: chatId, p_turn: turn, p_feedback: feedback };
}
