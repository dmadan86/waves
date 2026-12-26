import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  DEFAULT_REVIEW_CONFIG,
  WOW_KINDS,
  decideReviewPrompt,
  emptyReviewState,
  parseReviewState,
  recordPromptOutcome,
  recordPromptShown,
  recordWow,
  serializeReviewState,
  totalWow,
  type ReviewPromptConfig,
  type ReviewPromptState,
} from '../src/reviewPrompt';

const DAY = 24 * 60 * 60 * 1000;
const context = (
  overrides: Partial<{
    now: number;
    appVersion: string;
    sessionHadError: boolean;
    signedIn: boolean;
  }> = {},
) => ({
  now: 10 * DAY,
  appVersion: '1.0.0',
  sessionHadError: false,
  signedIn: true,
  ...overrides,
});
const eligible = () => ({ ...emptyReviewState(0), installedAt: 0, wow: { voice_expense: 2 } });
const frozen = <T>(value: T): T => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(frozen);
    Object.freeze(value);
  }
  return value;
};

describe('review prompt decisions', () => {
  it.each([
    ['signed_out', { signedIn: false }, {}, 'signed_out'],
    ['session_error', { sessionHadError: true }, {}, 'session_error'],
    ['opted_out', {}, { optedOut: true }, 'opted_out'],
    ['lifetime_cap', {}, { promptCount: 3 }, 'lifetime_cap'],
    ['too_new', { now: 3 * DAY - 1 }, { installedAt: 0 }, 'too_new'],
    ['cooldown', { now: 90 * DAY - 1 }, { lastPromptAt: 0 }, 'cooldown'],
    ['version_asked', {}, { askedVersions: ['1.0.0'] }, 'version_asked'],
    ['below_trigger', {}, { wow: { voice_expense: 1 } }, 'below_trigger'],
    ['trigger_used', {}, { wow: { voice_expense: 5 }, lastTriggerAnswered: 5 }, 'trigger_used'],
  ] as const)('returns %s', (_name, ctx, changes, reason) => {
    const state = { ...eligible(), ...changes } as ReviewPromptState;
    expect(decideReviewPrompt(state, context(ctx))).toEqual({ ask: false, reason });
  });

  it('uses the specified failure precedence', () => {
    const state = {
      ...eligible(),
      optedOut: true,
      promptCount: 3,
      lastPromptAt: 10 * DAY,
      askedVersions: ['1.0.0'],
    };
    expect(decideReviewPrompt(state, context({ signedIn: false, sessionHadError: true }))).toEqual({
      ask: false,
      reason: 'signed_out',
    });
    expect(decideReviewPrompt(state, context({ sessionHadError: true }))).toEqual({
      ask: false,
      reason: 'session_error',
    });
    expect(decideReviewPrompt(state, context())).toEqual({ ask: false, reason: 'opted_out' });
  });

  it('allows exact install age and cooldown boundaries, and blocks a backwards clock', () => {
    expect(
      decideReviewPrompt({ ...eligible(), wow: { voice_expense: 2 } }, context({ now: 3 * DAY })),
    ).toEqual({ ask: true });
    expect(
      decideReviewPrompt(
        { ...eligible(), wow: { voice_expense: 2 }, lastPromptAt: 0 },
        context({ now: 90 * DAY }),
      ),
    ).toEqual({ ask: true });
    expect(
      decideReviewPrompt({ ...eligible(), wow: { voice_expense: 2 } }, context({ now: -1 })),
    ).toEqual({ ask: false, reason: 'too_new' });
    expect(
      decideReviewPrompt(
        { ...eligible(), wow: { voice_expense: 2 }, lastPromptAt: 11 * DAY },
        context(),
      ),
    ).toEqual({ ask: false, reason: 'cooldown' });
  });

  it('counts any two wow kinds and advances through triggers', () => {
    const one = recordWow(emptyReviewState(0), 'voice_expense');
    expect(decideReviewPrompt({ ...one, installedAt: 0 }, context())).toEqual({
      ask: false,
      reason: 'below_trigger',
    });
    const two = recordWow(one, 'receipt_scan');
    expect(decideReviewPrompt({ ...two, installedAt: 0 }, context())).toEqual({ ask: true });
    const shown = recordPromptShown({ ...two, installedAt: 0 }, context(), DEFAULT_REVIEW_CONFIG);
    expect(shown.lastTriggerAnswered).toBe(2);
    expect(
      decideReviewPrompt(
        { ...shown, wow: { voice_expense: 5 } },
        context({ now: 100 * DAY, appVersion: '1.0.1' }),
      ),
    ).toEqual({ ask: true });
    expect(
      recordPromptShown({ ...emptyReviewState(0), wow: { voice_expense: 5 } }, context())
        .lastTriggerAnswered,
    ).toBe(5);
  });

  it('handles custom kind and trigger configuration', () => {
    const config: ReviewPromptConfig = {
      ...DEFAULT_REVIEW_CONFIG,
      wowKinds: ['voice_expense'],
      triggerCounts: [5, 1, 1, 0, -2],
    };
    expect(
      totalWow({ ...emptyReviewState(0), wow: { receipt_scan: 9, voice_expense: 1 } }, config),
    ).toBe(1);
    expect(
      decideReviewPrompt(
        { ...emptyReviewState(0), installedAt: 0, wow: { voice_expense: 1 } },
        context(),
        config,
      ),
    ).toEqual({ ask: true });
    expect(
      recordPromptShown({ ...emptyReviewState(0), wow: { voice_expense: 5 } }, context(), config)
        .lastTriggerAnswered,
    ).toBe(5);
  });

  it('applies lifetime cap and not-now opt out, while accepted outcomes reset the streak', () => {
    let state = emptyReviewState(0);
    state = recordPromptOutcome(state, 'not_now');
    expect(state.optedOut).toBe(false);
    state = recordPromptOutcome(state, 'not_now');
    expect(state.optedOut).toBe(true);
    expect(decideReviewPrompt({ ...eligible(), optedOut: true }, context())).toEqual({
      ask: false,
      reason: 'opted_out',
    });
    expect(recordPromptOutcome(state, 'accepted').notNowCount).toBe(0);
    let capped: ReviewPromptState = { ...eligible(), promptCount: 2 };
    capped = recordPromptShown(capped, context());
    expect(decideReviewPrompt(capped, context({ now: 100 * DAY, appVersion: '2' }))).toEqual({
      ask: false,
      reason: 'lifetime_cap',
    });
  });
});

describe('review state parsing and immutability', () => {
  it.each([null, '', 'not json', '[]', 42, false, undefined])(
    'replaces invalid input %p',
    (raw) => {
      expect(parseReviewState(raw, 123)).toEqual(emptyReviewState(123));
    },
  );

  it('parses strings and upgrades v0 while validating each field', () => {
    expect(
      parseReviewState(JSON.stringify({ v: 0, installedAt: 12, wow: { voice_expense: 2 } }), 99),
    ).toMatchObject({
      v: 0,
      installedAt: 12,
      wow: { voice_expense: 2 },
      promptCount: 0,
    });
    const parsed = parseReviewState(
      {
        v: 1,
        installedAt: Infinity,
        wow: { voice_expense: -1, receipt_scan: 1.5, statement_import: 2 },
        promptCount: NaN,
        lastPromptAt: 'bad',
        notNowCount: -1,
        lastTriggerAnswered: 1.5,
        askedVersions: ['a', 2, 'b'],
        optedOut: 'yes',
      },
      88,
    );
    expect(parsed).toMatchObject({
      installedAt: 88,
      wow: { statement_import: 2 },
      promptCount: 0,
      lastPromptAt: null,
      notNowCount: 0,
      lastTriggerAnswered: 0,
      askedVersions: ['a', 'b'],
      optedOut: false,
    });
  });

  it('keeps only the last 20 asked versions and preserves newer versions and extra fields', () => {
    const parsed = parseReviewState(
      {
        v: 8,
        askedVersions: Array.from({ length: 25 }, (_, i) => `${i}`),
        mystery: { kept: true },
      },
      0,
    );
    expect(parsed.v).toBe(8);
    expect(parsed.askedVersions).toHaveLength(20);
    expect(parsed.askedVersions[0]).toBe('5');
    expect(parsed.mystery).toEqual({ kept: true });
  });

  it('preserves unknown fields through every update and serialization', () => {
    const parsed = parseReviewState({ ...emptyReviewState(0), extra: { a: 1 } }, 10);
    const updated = recordPromptOutcome(
      recordPromptShown(recordWow(parsed, 'voice_expense'), context()),
      'accepted',
    );
    expect(parseReviewState(serializeReviewState(updated), 10)).toEqual(updated);
  });

  it('returns independent values and accepts frozen inputs', () => {
    const state = frozen({
      ...emptyReviewState(0),
      wow: frozen({ voice_expense: 1 }),
      askedVersions: frozen([]),
    });
    expect(() => recordWow(state, 'voice_expense')).not.toThrow();
    expect(() => recordPromptShown(state, context())).not.toThrow();
    expect(() => recordPromptOutcome(state, 'not_now')).not.toThrow();
    expect(state.wow.voice_expense).toBe(1);
  });
});

describe('review prompt lifecycle and properties', () => {
  it('asks at most three times and never twice within 90 days', () => {
    const cfg = { ...DEFAULT_REVIEW_CONFIG, triggerCounts: [2, 5, 9, 12] };
    let state = emptyReviewState(0);
    const asked: number[] = [];
    for (let day = 0; day <= 600; day += 1) {
      state = recordWow(state, WOW_KINDS[day % WOW_KINDS.length]!);
      const ctx = context({ now: day * DAY, appVersion: `1.${day}` });
      if (decideReviewPrompt(state, ctx, cfg).ask) {
        asked.push(day);
        state = recordPromptShown(state, ctx, cfg);
      }
    }
    expect(asked.length).toBeGreaterThanOrEqual(2);
    expect(asked.length).toBeLessThanOrEqual(3);
    asked.slice(1).forEach((day, i) => expect(day - asked[i]!).toBeGreaterThanOrEqual(90));
  });

  it('holds for random event sequences', () => {
    const event = fc.oneof(
      fc.constant({ type: 'wow' as const }),
      fc.constant({ type: 'shown' as const }),
      fc
        .constantFrom('accepted', 'not_really', 'not_now')
        .map((outcome) => ({ type: 'outcome' as const, outcome })),
      fc.integer({ min: 0, max: 120 }).map((days) => ({ type: 'time' as const, days })),
    );
    fc.assert(
      fc.property(fc.array(event, { maxLength: 100 }), (events) => {
        let now = 10 * DAY;
        let state: ReviewPromptState = { ...emptyReviewState(0), installedAt: 0 };
        for (const item of events) {
          if (item.type === 'wow') state = recordWow(state, 'voice_expense');
          if (item.type === 'shown')
            state = recordPromptShown(state, { now, appVersion: `v${state.promptCount}` });
          if (item.type === 'outcome') state = recordPromptOutcome(state, item.outcome);
          if (item.type === 'time') now += item.days * DAY;
          const decision = decideReviewPrompt(
            state,
            context({ now, appVersion: `next${state.promptCount}` }),
          );
          if (decision.ask) {
            expect(state.promptCount).toBeLessThan(3);
            expect(state.lastPromptAt === null || now - state.lastPromptAt >= 90 * DAY).toBe(true);
          }
          expect(parseReviewState(serializeReviewState(state), now)).toEqual(state);
        }
      }),
      { numRuns: 100 },
    );
  });
});
