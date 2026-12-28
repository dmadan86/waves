/**
 * Turning a stored notification into a sentence.
 *
 * The row is written by Postgres, which knows what happened and nothing about
 * who will read it. Language and currency formatting are decided here, at the
 * moment somebody opens their inbox — which is also the only moment at which
 * either is knowable.
 */

import { describe, expect, it } from 'vitest';

import { COPY, renderNotification } from '../src/index';

const TRIP = { group: 'Goa', amount: '42000', currency: 'INR' };

/** Every language the app offers a picker for. */
const SPOKEN = ['en', 'ta', 'hi', 'ar'] as const;

describe('reading a notification', () => {
  it('fills in the group it is about', () => {
    const { body } = renderNotification('trip_nudge_evening', TRIP, 'en-IN');
    expect(body).toContain('Goa');
    expect(body).not.toContain('{group}');
  });

  it('names who added you and to which group', () => {
    // The clone flow taps people already on Waves: `counterparty` is the adder,
    // `group` the group. Both placeholders must be gone, and the adder present.
    const { title } = renderNotification(
      'group_added',
      { counterparty: 'Ravi', group: 'Goa' },
      'en-IN',
    );
    expect(title).toContain('Ravi');
    expect(title).toContain('Goa');
    expect(title).not.toContain('{actor}');
    expect(title).not.toContain('{group}');
  });

  it('asks, in every language, who wants to add you to which group', () => {
    for (const lang of SPOKEN) {
      const { title, body } = renderNotification(
        'group_invite',
        { counterparty: 'Ravi', group: 'Goa' },
        lang,
      );
      expect(title, lang).toContain('Ravi');
      expect(title, lang).toContain('Goa');
      expect(title, lang).not.toContain('{');
      expect(body, lang).not.toBe('');
    }
  });

  it('says who imported how many expenses into which group, in every language', () => {
    // The one digest an import sends: `count` is the batch total as text.
    const facts = { counterparty: 'Ravi', group: 'Goa', count: '42' };
    for (const lang of SPOKEN) {
      const { title, body } = renderNotification('group_import', facts, lang);
      expect(title, lang).toContain('Ravi');
      expect(body, lang).toContain('42');
      expect(body, lang).toContain('Goa');
      expect(`${title} ${body}`, lang).not.toMatch(/\{\w+\}/);
    }
    // A row without a count (an older server) still reads as a sentence.
    const bare = renderNotification(
      'group_import',
      { counterparty: 'Ravi', group: 'Goa' },
      'en-IN',
    );
    expect(bare.title).toBe('Ravi imported expenses');
    expect(bare.body).not.toContain('undefined');
  });

  it('tells a removed person which group, in every language', () => {
    for (const language of SPOKEN) {
      const { title } = renderNotification('member_removed', { group: 'Goa' }, language);
      expect(title).toContain('Goa');
      expect(title).not.toContain('{group}');
    }
  });

  it('formats minor units as money, in the reader’s locale', () => {
    // 42000 paise is ₹420.00, and the row has no idea of either fact.
    const { body } = renderNotification('settlement_confirmed', TRIP, 'en-IN');
    expect(body).toContain('420');
    expect(body).not.toContain('42000');
  });

  it('reads in Tamil when that is what the reader uses', () => {
    const { title } = renderNotification('trip_nudge_morning', TRIP, 'ta-IN');
    const english = renderNotification('trip_nudge_morning', TRIP, 'en-IN');
    expect(title).not.toBe(english.title);
  });

  it('reads in Arabic when that is what the reader uses', () => {
    // Arabic shipped in the app four screens before it shipped here, and the
    // gap was invisible: `copyFor` fell through to English and sent it to
    // somebody whose entire app was in Arabic.
    const { title } = renderNotification('trip_nudge_morning', TRIP, 'ar-AE');
    const english = renderNotification('trip_nudge_morning', TRIP, 'en-IN');
    expect(title).not.toBe(english.title);
    expect(title).toMatch(/\p{Script=Arabic}/u);
  });

  it('falls back to English for a language nobody has translated yet', () => {
    const { title } = renderNotification('trip_nudge_morning', TRIP, 'fr-FR');
    expect(title).toBe(renderNotification('trip_nudge_morning', TRIP, 'en-IN').title);
  });
});

describe('what every language owes', () => {
  /**
   * The fallback in `copyFor` is a kindness to a language nobody has started,
   * and a trap for one somebody has. These two tests are the difference: they
   * fail when a language the picker offers has no table, and when a table has
   * a kind missing rather than quietly borrowing the English one.
   */
  it('has a table for every language the app offers', () => {
    for (const language of SPOKEN) {
      expect(COPY[language], language).toBeDefined();
    }
  });

  it('says every kind, in every language, without leaving it English', () => {
    const kinds = Object.keys(COPY.en.notifications);
    for (const language of SPOKEN) {
      for (const kind of kinds) {
        const entry = COPY[language].notifications[kind as keyof typeof COPY.en.notifications];
        expect(entry?.title.trim(), `${language}.${kind}`).toBeTruthy();
        expect(entry?.body.trim(), `${language}.${kind}`).toBeTruthy();
        if (language !== 'en') {
          expect(entry?.title, `${language}.${kind}`).not.toBe(
            COPY.en.notifications[kind as keyof typeof COPY.en.notifications].title,
          );
        }
      }
    }
  });
});

describe('an older app reading a newer server', () => {
  it('shows what the row said rather than a blank line', () => {
    // The server will grow notification kinds faster than everybody updates.
    const { title, body } = renderNotification('something_invented_next_year', TRIP, 'en-IN', {
      title: 'Settled automatically',
      body: 'Nobody said otherwise for a week',
    });
    expect(title).toBe('Settled automatically');
    expect(body).toBe('Nobody said otherwise for a week');
  });

  it('never prints the word undefined at somebody', () => {
    // A kind that names a fact the row did not carry drops it from the
    // sentence; it never prints `undefined` in its place.
    const rendered = renderNotification('settlement_confirmed', { group: 'Goa' }, 'en-IN');
    expect(`${rendered.title} ${rendered.body}`).not.toContain('undefined');
  });

  it('never shows a raw placeholder when the expense had no description or group name', () => {
    // An expense saved without a description, in a 1:1 group nobody named:
    // the push read "{description} · ₹100.00 in {group}".
    const bare = { counterparty: 'Vivek', amount: '10000', currency: 'INR' };
    const en = renderNotification('expense_added', bare, 'en-IN');
    expect(en.body).toBe('An expense · ₹100.00 in your group');
    for (const lang of SPOKEN) {
      for (const kind of Object.keys(COPY[lang].notifications)) {
        const { title, body } = renderNotification(kind, bare, lang);
        expect(`${title} ${body}`).not.toMatch(/\{\w+\}/);
      }
    }
  });
});

describe('company notifications', () => {
  const FACTS = {
    counterparty: 'Asha',
    name: 'Ravi',
    group: 'Acme',
    description: 'Fix the gate',
    amount: '50000',
    currency: 'INR',
  };
  const KINDS = [
    'company_leave_requested',
    'company_leave_approved',
    'company_leave_rejected',
    'company_claim_submitted',
    'company_claim_approved',
    'company_claim_rejected',
    'company_claim_reimbursed',
    'company_payment',
    'company_payment_undone',
    'company_task_assigned',
    'company_task_done',
    'company_task_blocked',
    'company_event',
    'company_estimate_accepted',
    'company_estimate_declined',
    'company_bill_paid',
    'company_ticket_assigned',
    'company_ticket_resolved',
    'company_vendor_payment',
    'company_vendor_order',
    'company_vendor_bill_submitted',
    'company_vendor_bill_confirmed',
    'company_vendor_bill_rejected',
    'company_vendor_bill_reply',
    'company_vendor_bill_remind',
    'company_vendor_payment_received',
    'company_vendor_payment_voided',
    'company_vendor_payment_disputed',
    'company_vendor_order_accepted',
    'company_vendor_order_rejected',
    'company_vendor_order_delivered',
    'company_vendor_order_received',
    'company_vendor_bill_due',
    'company_vendor_bill_overdue',
    'company_vendor_bills_summary',
  ];

  it.each(KINDS)('%s reads cleanly in every language', (kind) => {
    const en = renderNotification(kind, FACTS, 'en');
    for (const locale of SPOKEN) {
      const { title, body } = renderNotification(kind, FACTS, locale);
      expect(title.length).toBeGreaterThan(0);
      expect(`${title} ${body}`).not.toMatch(/[{}]|undefined/);
      if (locale !== 'en') expect(title).not.toBe(en.title);
    }
  });

  it('carries the reviewer note, and drops it cleanly when there is none', () => {
    const facts = { ...FACTS, note: 'rate is 380', count: '3' };
    expect(renderNotification('company_vendor_bill_rejected', facts, 'en').body).toBe(
      '₹500.00 · rate is 380',
    );
    expect(renderNotification('company_vendor_bill_rejected', FACTS, 'en').body).toBe('₹500.00');
    expect(renderNotification('company_vendor_bill_overdue', facts, 'en').body).toContain(
      '3 day(s) late',
    );
  });

  it('an app that does not know a vendor kind shows the stored English line', () => {
    const row = { title: 'Sri Steels sent a bill', body: 'Waiting' };
    expect(renderNotification('company_vendor_from_the_future', FACTS, 'ta', row)).toEqual(row);
  });

  it('names the employee and the task', () => {
    expect(renderNotification('company_leave_requested', FACTS, 'en').title).toContain('Ravi');
    expect(renderNotification('company_task_assigned', FACTS, 'en').body).toBe('Fix the gate');
  });
});

describe('part payment notice', () => {
  const facts = { amount: '200000', currency: 'INR', counterparty: 'Ravi', owed: '500000' };
  it('says "of" when the payment is smaller than what was owed', () => {
    const { title } = renderNotification('settlement_confirm_request', facts, 'en');
    expect(title).toMatch(/Ravi says they paid you .*2,000.* of .*5,000/);
  });
  it('is unchanged for a full payment', () => {
    const { title } = renderNotification(
      'settlement_confirm_request',
      { ...facts, owed: undefined },
      'en',
    );
    expect(title).not.toMatch(/ of /);
  });
});
