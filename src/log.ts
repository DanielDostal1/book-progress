import type { SupabaseClient } from '@supabase/supabase-js';
import { blank, dayKey, type Book, type ReadingLog, type Session } from './reading.ts';
import { measure } from './metrics.ts';

export const guestKey = 'cmd.guest.v1';
export type SavedLog = { log: ReadingLog; revision: number };
export type Snapshot = SavedLog & { dirty: boolean; raw: string | null };
export type Commit = (changes: Partial<ReadingLog>, justSaved?: string) => void;
export type Warn = (message: string) => void;

type Row = SavedLog & { user_id: string };
export type Database = {
  public: {
    Tables: {
      reading_logs: { Row: Row; Insert: Row; Update: SavedLog; Relationships: [] };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
  };
};

type FolioLog = {
  books: Book[];
  selected: string | null;
  sessions: { book: string; date: string; seconds: number; pages: number }[];
  timer: { date: string; since: number | null; milliseconds: number } | null;
};

export function migrate(old: FolioLog) {
  const log = { ...blank(), books: old.books, selected: old.selected };
  log.sessions = old.sessions.map(({ pages, ...session }, index) =>
    ({ ...session, id: `folio-${session.book}-${index}`, count: pages || undefined }));
  if (old.timer) {
    const { date, since, milliseconds } = old.timer;
    if (since == null) log.sessions.push({ date, book: old.selected, id: `folio-paused-${old.selected}`,
      seconds: Math.max(1, Math.floor(milliseconds / 1000)) });
    else log.timer = { date, book: old.selected, start: since - milliseconds };
  }
  return log;
}

const record = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const positive = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n > 0;
const validId = (value: unknown) => typeof value === 'string' && /^[\w-]+$/.test(value);
const date = (value: unknown) => typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value)
  && Number.isFinite(Date.parse(value));

function isBook(b: unknown): b is Book {
  return record(b) && validId(b.id) && typeof b.title === 'string' && typeof b.author === 'string'
    && positive(b.density) && (b.initial === 0 || positive(b.initial))
    && (b.total === null || (positive(b.total) && b.initial <= b.total));
}

function isSession(s: unknown): s is Session {
  return record(s) && validId(s.id) && date(s.date) && (s.book === null || validId(s.book))
    && positive(s.seconds) && (s.count == null || positive(s.count)) && (s.end == null || positive(s.end));
}

// Local storage and the JSON column can both contain data from older clients.
function checkLog(log: unknown): asserts log is ReadingLog {
  const invalid = 'Invalid reading log. Check your book and session details.';
  if (!record(log) || !positive(log.goal) || !Array.isArray(log.books) || !log.books.every(isBook)
    || !Array.isArray(log.sessions) || !log.sessions.every(isSession)) throw Error(invalid);
  const books = new Set(log.books.map(b => b.id));
  const timer = log.timer;
  if ((log.selected !== null && (typeof log.selected !== 'string' || !books.has(log.selected)))
    || books.size !== log.books.length || new Set(log.sessions.map(s => s.id)).size !== log.sessions.length
    || log.sessions.some(s => s.book !== null && !books.has(s.book))
    || (timer !== null && (!record(timer) || !positive(timer.start) || !date(timer.date) || timer.book !== log.selected))) {
    throw Error(invalid);
  }
}

export function validate(log: unknown) {
  checkLog(log);
  return measure(log, dayKey());
}

export function readBackup(text: string): ReadingLog {
  const log: unknown = JSON.parse(text);
  checkLog(log);
  if (log.timer) throw Error('Stop the timer on the original site and export again.');
  return log;
}

export function readLocal(key: string): Snapshot {
  const raw = localStorage.getItem(key);
  if (raw !== null) {
    const parsed: unknown = JSON.parse(raw);
    if (!record(parsed) || !(parsed.revision === 0 || positive(parsed.revision)) || typeof parsed.dirty !== 'boolean') {
      throw Error('Invalid saved reading log.');
    }
    checkLog(parsed.log);
    return { log: parsed.log, revision: parsed.revision, dirty: parsed.dirty, raw };
  }
  const old = key === guestKey && localStorage.getItem('folio.v1');
  const log = old ? migrate(JSON.parse(old)) : blank();
  checkLog(log);
  return { log, revision: 0, dirty: false, raw };
}

export function store(key: string, previous: Snapshot, changes: Partial<Omit<Snapshot, 'raw'>>): Snapshot {
  if (localStorage.getItem(key) !== previous.raw) throw Error('Log changed in another tab. Reload before saving.');
  const { log, revision, dirty } = { ...previous, ...changes };
  const raw = JSON.stringify({ log, revision, dirty });
  localStorage.setItem(key, raw);
  return { log, revision, dirty, raw };
}

export function importGuest(log: ReadingLog, guest: ReadingLog): ReadingLog {
  function append<T extends { id: string }>(current: T[], additions: T[]) {
    const ids = new Set(current.map(item => item.id));
    return current.concat(additions.filter(item => !ids.has(item.id)));
  }
  if (guest.timer) throw Error('Sign out and stop the guest timer before importing.');
  const empty = !log.books.length && !log.sessions.length && !log.timer;
  return {
    ...log, books: append(log.books, guest.books), sessions: append(log.sessions, guest.sessions),
    selected: empty ? guest.selected : log.selected,
    goal: empty ? guest.goal : log.goal
  };
}

type SyncResult =
  | { kind: 'uploaded'; revision: number }
  | { kind: 'downloaded' | 'conflict'; cloud: SavedLog }
  | null;

export async function sync(client: SupabaseClient<Database>, userId: string, snapshot: Omit<Snapshot, 'raw'>): Promise<SyncResult> {
  const table = () => client.from('reading_logs');
  const { log, revision, dirty } = snapshot;
  if (dirty) {
    const change = { log, revision: revision + 1 };
    const write = revision
      ? table().update(change).eq('user_id', userId).eq('revision', revision)
      : table().insert({ ...change, user_id: userId });
    const { data, error } = await write.select('revision').maybeSingle();
    if (error && error.code !== '23505') throw error;
    if (data) return { kind: 'uploaded', revision: data.revision };
  }
  const { data, error } = await table().select('revision,log').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  if (!data) {
    if (revision || dirty) throw Error('Cloud log unavailable.');
    return null;
  }
  if (data.revision === revision) return null;
  if (!positive(data.revision)) throw Error('Invalid cloud revision.');
  validate(data.log);
  return { kind: dirty ? 'conflict' : 'downloaded', cloud: data };
}
