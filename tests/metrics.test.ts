import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, shift, type Session } from '../src/reading.ts';
import { measure } from '../src/metrics.ts';
import { example } from './fixtures/example.ts';

const today = '2027-01-01';
const session = (date: string, extra?: Partial<Session>): Session =>
  ({ id: date, date, seconds: 600, book: null, ...extra });

test('time-only logs count for streaks, not pace; the streak survives through the next day', () => {
  const log = { ...blank(), sessions: [
    session('2026-12-30', { count: 10 }), session('2026-12-31'), session('2026-12-31')
  ] };
  assert.equal(measure(log, today).streak, 2);
  assert.equal(measure(log, shift(today, 1)).streak, 0);
  log.sessions.push(session(today));
  const m = measure(log, today);
  assert.equal(m.longest, 3);
  assert.equal(m.wpm, 250);
  assert.deepEqual(m.months.map(x => [x.days, x.seconds, x.pages]), [[2, 1800, 10], [1, 600, 0]]);
  assert.equal(m.days.get('2026-12-31'), 1200);
});

test('entering a missing page preserves later bookmarks and recalculates pace', () => {
  const log = { ...blank(), sessions: [session(today), session(today, { id: 'next', end: 15 })] };
  assert.equal(measure(log, today).wpm, null);
  log.sessions[0].end = 8;
  const m = measure(log, today);
  assert.equal(m.pages, 15);
  assert.equal(m.entries[0].pages, 7);
  assert.equal(m.wpm, 188);
  log.sessions[0].end = 16;
  assert.throws(() => measure(log, today), /after page/);
});

test('the example is consistent across DST and calendar boundaries', () => {
  for (const date of [today, '2026-06-01', '2026-03-09']) {
    const m = measure(example(date), date);
    assert.equal(m.streak, 7);
    assert.ok(m.months.length >= 6);
    assert.ok(m.entries.every(s => s.page <= (m.books.get(s.book)?.total ?? 0)));
  }
});
