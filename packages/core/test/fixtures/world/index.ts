/**
 * Shared test data: `import { WORLD, ... } from '@waves/core/testing'`.
 *
 * Fictional, fixed and international. Use a named scenario (`WORLD.trip`) when the
 * test is about its facts, `generateExpenses` when it needs volume, the `*Row`
 * builders for database shapes, and `fakeSupabase` to run a real client over them.
 */

export * from './fakeSupabase.js';
export * from './generate.js';
export * from './people.js';
export * from './rows.js';
export * from './scenarios.js';
