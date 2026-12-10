/**
 * What an Ask question looks like when it may leave the phone: amounts, names,
 * emails and phone numbers masked, before the log call is built.
 */

import { describe, expect, it } from 'vitest';

import { maskAskText } from '../src/lib/askLog/mask';
import { exchangeParams, feedbackParams } from '../src/lib/askLog/params';

const ctx = {
  people: ['Ravi', 'Ravi Kumar', 'Anu'],
  groups: ['Goa trip'],
  merchants: ['Swiggy', 'Phoenix Mall'],
  notes: ['dentist for Meera'],
};

describe('maskAskText', () => {
  it('masks every kind of amount', () => {
    expect(maskAskText('did I spend ₹1,000.00 or 1k or 2.5 lakh or Rs. 500', ctx)).toBe(
      'did I spend [amount] or [amount] or [amount] or [amount]',
    );
    expect(maskAskText('paid 300, then 45', ctx)).toBe('paid [amount], then [amount]');
  });

  it('masks known names as whole words, any case, longest first', () => {
    expect(maskAskText('does ravi kumar owe me for the GOA TRIP at swiggy', ctx)).toBe(
      'does [person] owe me for the [group] at [merchant]',
    );
    expect(maskAskText('did Ravi pay Anu', ctx)).toBe('did [person] pay [person]');
    // Not inside another word.
    expect(maskAskText('Ravinder and Anuradha', ctx)).toBe('Ravinder and Anuradha');
  });

  it('masks spelled-out English amounts, but not every number word', () => {
    expect(maskAskText('did I spend five hundred or two thousand and fifty', ctx)).toBe(
      'did I spend [amount] or [amount]',
    );
    expect(maskAskText('half a lakh, twenty-five thousand, 1.5k, 5 lakh', ctx)).toBe(
      '[amount], [amount], [amount], [amount]',
    );
    expect(maskAskText('paid fifty rupees, then rs one', ctx)).toBe('paid [amount], then [amount]');
    expect(maskAskText('which one is my top five category', ctx)).toBe(
      'which one is my top five category',
    );
  });

  it('masks ledger places and notes', () => {
    expect(maskAskText('what did I spend at phoenix mall on the Dentist for Meera', ctx)).toBe(
      'what did I spend at [merchant] on the [note]',
    );
  });

  it('masks emails and phone numbers', () => {
    expect(maskAskText('mail ravi.k@example.com or call +91 98765 43210', ctx)).toBe(
      'mail [email] or call [phone]',
    );
  });

  it('leaves a question with nothing private alone', () => {
    expect(maskAskText('where did my money go this month', ctx)).toBe(
      'where did my money go this month',
    );
  });
});

describe('exchangeParams', () => {
  it('masks the question and the AI reply, and sends the chat id, not a profile', () => {
    const params = exchangeParams(
      {
        chatId: 'chat-1',
        turn: 2,
        question: 'how much did Ravi spend, 500?',
        chip: null,
        intent: null,
        source: 'ai',
        answerKind: 'ai',
        aiReply: 'Ravi spent INR 500.00',
        plan: 'pro',
        locale: 'en-IN',
        appVersion: '1.2.3',
      },
      ctx,
    );
    expect(params).toEqual({
      p_chat_id: 'chat-1',
      p_turn: 2,
      p_question: 'how much did [person] spend, [amount]?',
      p_chip: null,
      p_intent: null,
      p_source: 'ai',
      p_answer_kind: 'ai',
      p_ai_reply: '[person] spent [amount]',
      p_plan: 'pro',
      p_locale: 'en-IN',
      p_app_version: '1.2.3',
    });
  });

  it('masks before it cuts, so a name across the cut is not left half-shown', () => {
    // "Ravi Kumar" straddles character 500 of the raw question.
    const question = `${'x'.repeat(495)} Ravi Kumar`;
    const params = exchangeParams(
      {
        chatId: 'chat-1',
        turn: 1,
        question,
        chip: null,
        intent: null,
        source: 'phone',
        answerKind: 'total',
        aiReply: null,
        plan: 'free',
        locale: 'en',
        appVersion: '1',
      },
      ctx,
    );
    expect(params.p_question).toBe(`${'x'.repeat(495)} [per`);
    expect(String(params.p_question)).not.toContain('Ravi');
  });

  it('builds feedback arguments', () => {
    expect(feedbackParams('chat-1', 3, 'down')).toEqual({
      p_chat_id: 'chat-1',
      p_turn: 3,
      p_feedback: 'down',
    });
  });
});
