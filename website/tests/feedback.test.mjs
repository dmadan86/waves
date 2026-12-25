// Self-check: node --experimental-strip-types website/tests/feedback.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  errorKey,
  listHref,
  miniMarkdown,
  parseListParams,
  timeAgo,
  validateComment,
  validatePost,
} from '../src/lib/feedback.ts';

test('validatePost enforces the limits and the fixed categories', () => {
  const ok = { title: 'Dark mode', body: 'please', category: 'feature' };
  assert.equal(validatePost(ok), null);
  assert.equal(validatePost({ ...ok, title: '  ' }), 'invalid_input');
  assert.equal(validatePost({ ...ok, title: 'a'.repeat(121) }), 'invalid_input');
  assert.equal(validatePost({ ...ok, title: 'a'.repeat(120) }), null);
  assert.equal(validatePost({ ...ok, body: 'a'.repeat(4001) }), 'invalid_input');
  assert.equal(validatePost({ ...ok, category: 'nope' }), 'invalid_input');
  assert.equal(validateComment(''), 'invalid_input');
  assert.equal(validateComment('a'.repeat(2001)), 'invalid_input');
  assert.equal(validateComment('hi'), null);
});

test('parseListParams clamps junk and listHref drops defaults', () => {
  assert.deepEqual(parseListParams({}), { sort: 'top', category: null, q: '', page: 1 });
  assert.deepEqual(parseListParams({ sort: 'new', category: 'bug', q: ' x ', page: '3' }), {
    sort: 'new',
    category: 'bug',
    q: 'x',
    page: 3,
  });
  const junk = parseListParams({
    sort: 'evil',
    category: ['bug', 'x'],
    page: '-4',
    q: 'a'.repeat(300),
  });
  assert.equal(junk.sort, 'top');
  assert.equal(junk.category, 'bug');
  assert.equal(junk.page, 1);
  assert.equal(junk.q.length, 100);
  assert.equal(listHref({ sort: 'top', page: 1 }), '/en/feedback');
  assert.equal(listHref({ sort: 'new', q: 'a b', page: 2 }), '/en/feedback?sort=new&q=a+b&page=2');
});

test('timeAgo', () => {
  const now = Date.parse('2026-12-24T12:00:00Z');
  assert.equal(timeAgo('2026-12-24T11:59:50Z', now), 'just now');
  assert.equal(timeAgo('2026-12-24T11:00:00Z', now), '1 hour ago');
  assert.equal(timeAgo('2026-12-21T12:00:00Z', now), '3 days ago');
  assert.equal(timeAgo('2026-12-25T12:00:00Z', now), 'just now');
});

test('errorKey maps database error codes', () => {
  assert.equal(errorKey('rate_limited'), 'rate_limited');
  assert.equal(errorKey('boom'), 'network');
  assert.equal(errorKey(undefined), 'network');
});

test('miniMarkdown makes paragraphs and bullet lists only', () => {
  assert.deepEqual(miniMarkdown('Hello\nworld\n\n- a\n- b\n\n<script>x</script>'), [
    { type: 'p', text: 'Hello world' },
    { type: 'ul', items: ['a', 'b'] },
    { type: 'p', text: '<script>x</script>' },
  ]);
  assert.deepEqual(miniMarkdown(''), []);
});
