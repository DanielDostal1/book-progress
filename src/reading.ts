export type Book = {
  id: string;
  title: string;
  author: string;
  initial: number;
  total: number | null;
  density: number;
};

export type Session = {
  id: string;
  book: string | null;
  date: string;
  seconds: number;
  count?: number | null;
  end?: number | null;
};

export type Timer = { book: string | null; date: string; start: number };
export type ReadingLog = {
  books: Book[];
  sessions: Session[];
  selected: string | null;
  timer: Timer | null;
  goal: number;
};

export function blank(): ReadingLog {
  return { books: [], selected: null, timer: null, sessions: [], goal: 30 };
}

export const id = () => crypto.getRandomValues(new Uint32Array(4)).join('-');

export function replaceSession(sessions: Session[], entry: Session) {
  const index = sessions.findIndex(s => s.id === entry.id);
  return index < 0 ? [...sessions, entry] : sessions.map(s => s.id === entry.id ? entry : s);
}

// Keep calendar days local even when a session crosses a DST boundary.
export function dayKey(date = new Date()) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

export function shift(day: string, offset: number) {
  const date = new Date(`${day}T12:00`);
  date.setDate(date.getDate() + offset);
  return dayKey(date);
}

export function dateText(day: string, options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }) {
  return new Date(`${day}T12:00`).toLocaleDateString('en-US', options);
}

export const fullDate = (day: string) => dateText(day, { month: 'short', day: 'numeric', year: 'numeric' });
export const monthName = (month: string) => dateText(`${month}-01`, { month: 'long', year: 'numeric' });
export const amount = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`;

export function weekOf(day: string) {
  const monday = new Date(`${day}T12:00`);
  monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(monday);
    date.setDate(monday.getDate() + index);
    return dayKey(date);
  });
}

export function elapsedSeconds(timer: Timer, now = Date.now()) {
  return Math.max(0, Math.floor((now - timer.start) / 1000));
}

export function formatClock(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const parts = [Math.floor(seconds / 60) % 60, seconds % 60];
  if (hours) parts.unshift(hours);
  return parts.map(part => String(part).padStart(2, '0')).join(':');
}

export function duration(seconds: number) {
  if (seconds > 0 && seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m` + (seconds % 60 ? ` ${seconds % 60}s` : '');
  return `${Math.floor(minutes / 60)}h` + (minutes % 60 ? ` ${minutes % 60}m` : '');
}

function csvRows(text: string) {
  const rows: string[][] = [];
  let quoted = false, cell = '', row: string[] = [];
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && (c === ',' || c === '\n' || c === '\r')) {
      row.push(cell.trim());
      cell = '';
      if (c !== ',') {
        rows.push(row);
        row = [];
        if (c === '\r' && text[i + 1] === '\n') i++;
      }
    } else cell += c;
  }
  if (quoted) throw new Error('The CSV ends inside a quoted field. Try exporting it again.');
  if (cell || row.length) rows.push([...row, cell.trim()]);
  return rows;
}

type BookName = Pick<Book, 'title' | 'author'>;

export function goodreadsBooks(text: string, existing: BookName[]) {
  const [headers = [], ...rows] = csvRows(text);
  const titleAt = headers.indexOf('Title');
  const authorAt = headers.indexOf('Author');
  const pagesAt = headers.indexOf('Number of Pages');
  const shelfAt = headers.indexOf('Exclusive Shelf');
  if (titleAt < 0 || authorAt < 0) throw new Error('Choose a Goodreads CSV with Title and Author columns.');
  const key = ({ title, author }: BookName) => `${title}\n${author}`.toLowerCase();
  const seen = new Set(existing.map(key));
  const current: Omit<Book, 'id'>[] = [], others: Omit<Book, 'id'>[] = [];
  for (const row of rows) {
    const title = row[titleAt], author = row[authorAt] || '';
    if (!title || seen.has(key({ title, author }))) continue;
    seen.add(key({ title, author }));
    const pages = Number(row[pagesAt]);
    const total = Number.isInteger(pages) && pages > 0 && pages <= 999999 ? pages : null;
    const shelf = row[shelfAt] === 'currently-reading' ? current : others;
    shelf.push({ title, author, total, initial: 0, density: 250 });
  }
  return current.concat(others);
}
