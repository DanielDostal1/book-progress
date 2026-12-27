import test from 'node:test';
import assert from 'node:assert/strict';
import { dayKey, weekOf, elapsedSeconds, formatClock, blank, replaceSession, goodreadsBooks } from '../src/reading.ts';
import { measure } from '../src/metrics.ts';
import { migrate } from '../src/log.ts';

test('the calendar uses local Monday through Sunday across year boundaries', () => {
  assert.equal(dayKey(new Date(2026, 11, 31, 23, 58)), '2026-12-31');
  assert.deepEqual(weekOf('2027-01-03'), [
    '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'
  ]);
  assert.equal(weekOf('2026-03-09')[6], '2026-03-15');
});

test('a saved timer includes background time and excludes stopped time', () => {
  const timer = { date: '2026-12-27', since: 5000, milliseconds: 3000 };
  const migrated = migrate({ books: [], selected: null, sessions: [], timer });
  assert.ok(migrated.timer);
  assert.equal(formatClock(elapsedSeconds(migrated.timer, 62000)), '01:00');
  assert.equal(formatClock(elapsedSeconds(migrated.timer, 3603000)), '01:00:01');
  assert.equal(elapsedSeconds(migrated.timer, 1000), 0);
});

const book = { id: 'a', title: 'Book A', author: '', total: null, density: 200, initial: 5 };
const books = [book, { ...book, id: 'b', title: 'Book B', density: 300 }];
const sessions = [
  { id: '1', book: 'a', date: '2026-12-21', count: 10, seconds: 600 },
  { id: '2', book: 'b', date: '2026-12-21', count: 20, seconds: 1200 },
  { id: '3', book: 'a', date: '2026-12-23', count: 6, seconds: 240 }
];
const log = { ...blank(), books, sessions, selected: book.id };

test('WPM weights the books by words and time, including seconds', () => {
  const today = '2026-12-23';
  assert.equal(measure(blank(), today).wpm, null);
  const { seconds, pages, wpm } = measure(log, today);
  assert.deepEqual({ seconds, pages, wpm }, { seconds: 2040, pages: 36, wpm: 271 });
});

test('backfilling by ending page and editing respect the order of sessions', () => {
  const date = '2026-12-21';
  const backfill = { id: '4', book: 'a', date, end: 18, seconds: 180 };
  const updated = replaceSession(sessions, backfill);
  const m = measure({ ...log, sessions: updated }, '2026-12-23');
  assert.equal(m.book.page, 24);
  assert.equal(m.entries.find(s => s.id === '4')?.start, 15);
  const edited = replaceSession(updated, { ...sessions[0], count: 8 });
  assert.deepEqual(edited.map(s => s.id), ['1', '2', '3', '4']);
  const after = measure({ ...log, sessions: edited }, '2026-12-23');
  assert.equal(after.entries.find(s => s.id === '4')?.start, 13);
  assert.equal(after.book.page, 24);
  assert.equal(sessions[0].count, 10);
});

test('Goodreads import handles quoted fields, multiline reviews, duplicates and page totals', () => {
  const csv = '\uFEFFTitle,Author,Number of Pages,My Review,Exclusive Shelf\r\n' +
    '"A, B",Author,,,"read"\r\n"With ""quotes""",Writer,42,"first\nsecond",currently-reading\r\n' +
    'Known,Author,20,,read\r\n"A, B",Author,1,,read';
  const imported = goodreadsBooks(csv, [{ title: 'known', author: 'Author' }]);
  assert.deepEqual(imported.map(b => [b.title, b.total]), [['With "quotes"', 42], ['A, B', null]]);
  assert.throws(() => goodreadsBooks('Wrong,File', []), /Title and Author/);
  assert.throws(() => goodreadsBooks('Title,Author\n"broken', []), /quoted field/);
});
