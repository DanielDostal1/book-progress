import { dateText, shift, weekOf, type Book, type ReadingLog } from './reading.ts';

type Progress = Omit<Book, 'id'> & { id: string | null; page: number; gap?: boolean };
type Month = { key: string; seconds: number; pages: number; days: number };
export type Metrics = ReturnType<typeof measure>;

// An ending page is a checkpoint. Filling an earlier gap can change the
// count at the checkpoint, but never silently move that bookmark.
export function measure(data: ReadingLog, today: string) {
  const books = new Map<string | null, Progress>(data.books.map(b => [b.id, { ...b, page: b.initial }]));
  books.set(null, { id: null, title: 'No book selected', author: '', initial: 0, total: null, page: 0, density: 250 });
  const selected = books.get(data.selected);
  if (!selected) throw Error('The selected book is missing.');
  const days = new Map<string, number>();
  const months = new Map<string, Month>();
  let seconds = 0, pages = 0, timed = 0, words = 0;
  const entries = [...data.sessions].sort((a, b) => a.date.localeCompare(b.date)).map(s => {
    const book = books.get(s.book);
    if (!book) throw Error('A session refers to a missing book.');
    const start = book.page;
    const count = s.end != null ? s.end - start : s.count;
    if (count != null && count < 1) throw Error(`The ending page on ${dateText(s.date)} must be after page ${start}.`);
    book.page += count || 0;
    if (book.total && book.page > book.total) throw Error(`This would pass the last page (${book.total}). Check your entry or book length.`);
    const measured = count && !(s.end && book.gap);
    if (measured) {
      words += count * book.density;
      timed += s.seconds;
    }
    if (!count) book.gap = true;
    if (s.end) book.gap = false;
    seconds += s.seconds;
    pages += count || 0;
    const key = s.date.slice(0, 7);
    const month = months.get(key) || { key, seconds: 0, pages: 0, days: 0 };
    month.seconds += s.seconds;
    month.pages += count || 0;
    if (!days.has(s.date)) month.days++;
    months.set(key, month);
    days.set(s.date, (days.get(s.date) || 0) + s.seconds);
    return { ...s, start, pages: count, page: book.page, wpm: measured ? Math.round(count * book.density * 60 / s.seconds) : null };
  }).reverse();
  let last: string | undefined, run = 0, longest = 0;
  for (const date of days.keys()) {
    run = last && shift(last, 1) === date ? run + 1 : 1;
    longest = Math.max(run, longest);
    last = date;
  }
  const streak = last === today || last === shift(today, -1) ? run : 0;
  const week = weekOf(today);
  const recent = Array.from({ length: 7 }, (_, i) => shift(today, i - 6));
  const sum = (dates: string[]) => dates.reduce((n, d) => n + (days.get(d) || 0), 0);
  return {
    books, book: selected, entries, days, months: [...months.values()],
    streak, longest, seconds, pages, wpm: timed ? Math.round(words * 60 / timed) : null,
    week, recent, weekTime: sum(week), recentTime: sum(recent), daily: days.get(today) || 0,
    today, goal: data.goal, running: Boolean(data.timer)
  };
}
