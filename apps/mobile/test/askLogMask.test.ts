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
  merchants: ['Swiggy'],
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

  it('builds feedback arguments', () => {
    expect(feedbackParams('chat-1', 3, 'down')).toEqual({
      p_chat_id: 'chat-1',
      p_turn: 3,
      p_feedback: 'down',
    });
  });
});
