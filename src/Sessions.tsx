import { useState, type ChangeEvent, type SubmitEvent } from 'react';
import { validate, type Commit, type Warn } from './log.ts';
import type { Metrics } from './metrics.ts';
import {
  amount, dateText, dayKey, duration, fullDate, id, monthName, replaceSession,
  type ReadingLog, type Session
} from './reading.ts';
import { errorMessage, Icon } from './ui.tsx';

export function historyTitle(filter = '') {
  if (filter === 'pending') return 'Missing pages';
  if (filter.length === 10) return fullDate(filter);
  return filter ? monthName(filter) : 'History';
}

type HistoryProps = {
  metrics: Metrics;
  filter?: string;
  showHistory: (filter?: string) => void;
  addSession: (date?: string) => void;
  editSession: (entry: Session) => void;
};

export function History({ metrics, filter = '', showHistory, addSession, editSession }: HistoryProps) {
  const pending = metrics.entries.filter(s => !s.pages);
  const entries = filter === 'pending' ? pending : metrics.entries.filter(s => s.date.startsWith(filter));
  return <>
    <div className="between">
      <button className="inline" onClick={() => addSession(filter.length === 10 ? filter : undefined)}>
        <Icon name="plus" size={17} /> Log session
      </button>
      {filter ? <button className="inline" onClick={() => showHistory()}>All sessions</button>
        : pending.length > 0 && <button className="inline" onClick={() => showHistory('pending')}>{pending.length} missing pages</button>}
    </div>
    <p className="muted">{entries.length
      ? `${amount(entries.length, 'session')}, ${duration(entries.reduce((n, s) => n + s.seconds, 0))}`
      : 'No sessions here yet.'}</p>
    {entries.map(entry => <button key={entry.id} className="entry" onClick={() => editSession(entry)}>
      <span>{metrics.books.get(entry.book)?.title}
        <small>{entry.date === metrics.today ? 'Today' : dateText(entry.date)}, {entry.pages ? amount(entry.pages, 'page') : 'add page'}</small>
      </span>
      <span>{duration(entry.seconds)}</span><Icon name="next" size={16} />
    </button>)}
  </>;
}

type PagePromptProps = Pick<HistoryProps, 'metrics' | 'showHistory' | 'editSession'> & {
  last: string | undefined;
  sessions: Session[];
  commit: Commit;
  later: () => void;
};

export function PagePrompt({ metrics, last, sessions, commit, later, showHistory, editSession }: PagePromptProps) {
  const waiting = metrics.entries.filter(s => !s.pages);
  if (!waiting.length) return null;
  const just = waiting.find(s => s.id === last);
  if (!just) return <button className="later" onClick={() => waiting.length === 1
    ? editSession(waiting[0]) : showHistory('pending')}>
    {waiting.length === 1 ? 'Add page to saved session' : `Add pages to ${waiting.length} sessions`}
  </button>;
  return <section className="follow" aria-label="Session saved">
    <div className="between">
      <button className="inline" onClick={() => editSession(just)}>✓ Saved {duration(just.seconds)}</button>
      <button className="inline" onClick={later}>Later</button>
    </div>
    <form className="quick" key={just.id} onSubmit={event => {
      event.preventDefault();
      const end = Number(new FormData(event.currentTarget).get('page'));
      commit({ sessions: sessions.map(s => s.id === just.id ? { ...s, end } : s) });
    }}>
      <input aria-label="Ending page" required type="number" inputMode="numeric" name="page" min={just.start + 1} max="999999" placeholder="Ending page (optional)" />
      <button className="submit">Set page</button>
    </form>
  </section>;
}

function estimate(log: ReadingLog, entry: Session) {
  try {
    const sessions = replaceSession(log.sessions, { ...entry, seconds: entry.seconds || 1 });
    const result = validate({ ...log, sessions }).entries.find(s => s.id === entry.id);
    if (!result) return '';
    return `Starting at page ${result.start}` + (result.pages ? `, ending at ${result.page}` : '')
      + (entry.seconds && result.wpm ? `, about ${result.wpm} WPM` : '') + '.';
  } catch (e) { return errorMessage(e); }
}

type SessionFormProps = { log: ReadingLog; entry?: Session; date?: string; commit: Commit; warn: Warn };

export function SessionForm({ log, entry, date, commit, warn }: SessionFormProps) {
  const [entryId] = useState(() => entry?.id ?? id());
  const [draft, setDraft] = useState(() => ({
    book: (entry ? entry.book : log.selected) ?? '',
    date: entry?.date ?? date ?? dayKey(),
    minutes: entry ? String(Math.floor(entry.seconds / 60)) : '',
    seconds: entry ? String(entry.seconds % 60) : '',
    mode: entry?.count ? 'count' : 'end',
    pages: String(entry?.end ?? entry?.count ?? '')
  }));
  function field(name: keyof typeof draft) {
    return {
      name, value: draft[name],
      onChange: (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        setDraft({ ...draft, [name]: event.currentTarget.value });
      }
    };
  }
  const next: Session = {
    id: entryId, book: draft.book || null, date: draft.date,
    seconds: Number(draft.minutes) * 60 + Number(draft.seconds)
  };
  if (draft.pages) next[draft.mode === 'count' ? 'count' : 'end'] = Number(draft.pages);

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!next.seconds) return warn('Enter how long you read.');
    commit({ sessions: replaceSession(log.sessions, next) });
  }
  function remove() {
    if (confirm('Delete this session?')) commit({ sessions: log.sessions.filter(s => s.id !== entryId) });
  }

  return <form onSubmit={submit}>
    <label>Book<select {...field('book')}>
      <option value="">No book selected</option>
      {log.books.map(b => <option value={b.id} key={b.id}>{b.title}</option>)}
    </select></label>
    <label>Date<input type="date" {...field('date')} max={dayKey()} required /></label>
    <div className="columns">
      <label>Minutes<input type="number" inputMode="numeric" min="0" max="999999" {...field('minutes')} placeholder="0" /></label>
      <label>Seconds<input type="number" inputMode="numeric" min="0" max="59" {...field('seconds')} placeholder="0" /></label>
    </div>
    <div className="progress">
      <label>Progress (optional)<select {...field('mode')}>
        <option value="end">Ending page</option>
        <option value="count">Pages read</option>
      </select></label>
      <input type="number" inputMode="numeric" min="1" max="999999" {...field('pages')}
        aria-label="Page number or count" placeholder="Leave blank to add later" />
    </div>
    <p id="estimate" className="muted" aria-live="polite">{estimate(log, next)}</p>
    <button className="submit">Save session</button>
    {entry && <button className="danger" type="button" onClick={remove}>Delete session</button>}
  </form>;
}
