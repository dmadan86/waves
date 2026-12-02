import { describe, expect, it } from 'vitest';

import { STRINGS_BY_LANGUAGE } from '../src/i18n';
import { approvalsAnswer, companyVoiceAsk } from '../src/lib/voiceCompany';

describe('companyVoiceAsk', () => {
  it('leaves an ordinary own expense alone', () => {
    for (const say of [
      'diesel 2200',
      'lunch 450 yesterday',
      'present for the client 2000',
      'पेट्रोल 500',
    ])
      expect(companyVoiceAsk(say)).toBeNull();
  });
  it('takes a question about approvals in any of the four languages', () => {
    for (const say of [
      'what is pending for approval this week',
      'how many approvals are waiting',
      'approval kitne baaki hain',
      'मंज़ूरी के लिए क्या बाकी है',
      'ஒப்புதலுக்கு எத்தனை நிலுவை',
      'كم طلب بانتظار الموافقة',
    ])
      expect(companyVoiceAsk(say)).toBe('approvals');
  });
  it('never lets pay, attendance or an approval be saved as an expense', () => {
    for (const say of [
      'advance 5000 to Ravi',
      'pay wages 12000 to Suresh',
      'bata 300 for Kumar',
      'salary 18000 Priya',
      'Ravi ko 2000 एडवांस',
      'mark Ravi present today',
      'Ravi worked 3 days this week',
      'approve Ravi fuel expense',
      'approve 500 for Ravi',
      'سلفة 300 لأحمد',
      'குமாருக்கு முன்பணம் 2000',
    ])
      expect(companyVoiceAsk(say)).toBe('unsupported');
  });
});

describe('approvalsAnswer', () => {
  const strings = STRINGS_BY_LANGUAGE.en.company;
  const base = { currency: 'INR', locale: 'en-IN', strings };
  it('says so when nothing is waiting', () => {
    expect(approvalsAnswer({ ...base, amounts: [], reviewing: true })).toBe(
      'Nothing is waiting for approval.',
    );
  });
  it('counts and totals what a reviewer can approve, or what the speaker sent in', () => {
    expect(approvalsAnswer({ ...base, amounts: [120000n, 300000n], reviewing: true })).toBe(
      'Waiting for your approval: 2 · ₹4,200',
    );
    expect(approvalsAnswer({ ...base, amounts: [50000n], reviewing: false })).toBe(
      'Your entries waiting for approval: 1 · ₹500',
    );
  });
  it('has the strings in every language', () => {
    for (const language of ['en', 'hi', 'ta', 'ar'] as const) {
      const company = STRINGS_BY_LANGUAGE[language].company;
      for (const key of ['voicePendingReview', 'voicePendingMine'] as const)
        expect(company[key]).toMatch(/\{count\}.*\{amount\}/);
      expect(company.voiceNotYet.length).toBeGreaterThan(20);
    }
  });
});
