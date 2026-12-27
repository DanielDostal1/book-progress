import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { User } from '@supabase/supabase-js';
import { Account, AccountStatus, SignIn } from './Account.tsx';
import { BookForm, ImportBooks, Library, TransferLog } from './Library.tsx';
import { History, historyTitle, PagePrompt, SessionForm } from './Sessions.tsx';
import { GoalForm, Heatmap, Stats } from './Stats.tsx';
import { ReadingTimer } from './Timer.tsx';
import { errorMessage, Sheet } from './ui.tsx';
import { dayKey, duration, type Session } from './reading.ts';
import type { Commit } from './log.ts';
import { measure } from './metrics.ts';
import { useLog, useUser } from './useLog.ts';

type Panel =
  | { kind: 'library' | 'import' | 'transfer' | 'stats' | 'goal' | 'account' }
  | { kind: 'book'; id?: string }
  | { kind: 'history'; filter?: string }
  | { kind: 'session'; entry?: Session; date?: string };

function useToday() {
  const [today, setToday] = useState(dayKey);
  useEffect(() => {
    const update = () => setToday(dayKey());
    const interval = setInterval(update, 30000);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
  return today;
}

function Tracker({ user }: { user: User | null }) {
  const [panel, setPanel] = useState<Panel | null>(null);
  const [last, setLast] = useState<string>();
  const [error, warn] = useState('');
  const state = useLog(user?.id, panel !== null && panel.kind !== 'account');
  const { log } = state;
  const today = useToday();
  const metrics = useMemo(() => measure(log, today), [log, today]);

  function open(next: Panel | null) {
    warn('');
    setPanel(next);
  }
  const close = () => open(null);
  const showHistory = (filter?: string) => open({ kind: 'history', filter });
  const addSession = (date?: string) => open({ kind: 'session', date });
  const editSession = (entry: Session) => open({ kind: 'session', entry });
  const commit: Commit = (changes, justSaved) => {
    try {
      state.save({ ...log, ...changes });
      setLast(justSaved);
      close();
    } catch (e) { warn(errorMessage(e)); }
  };

  function sheet(title: string, content: ReactNode) {
    return <Sheet title={title} close={close} error={error}>{content}</Sheet>;
  }
  function renderPanel() {
    switch (panel?.kind) {
      case 'library':
        return sheet('Library', <Library metrics={metrics} commit={commit}
          transfer={user ? undefined : () => open({ kind: 'transfer' })}
          editBook={id => open({ kind: 'book', id })} importBooks={() => open({ kind: 'import' })} />);
      case 'transfer':
        return sheet('Transfer guest log', <TransferLog log={log} commit={commit} warn={warn} />);
      case 'book': {
        const book = log.books.find(b => b.id === panel.id);
        return sheet(book ? 'Edit book' : 'Add book', <BookForm book={book} log={log} commit={commit} warn={warn} />);
      }
      case 'import':
        return sheet('Import Goodreads', <ImportBooks books={log.books} commit={commit} warn={warn} />);
      case 'history':
        return sheet(historyTitle(panel.filter), <History metrics={metrics} filter={panel.filter}
          showHistory={showHistory} addSession={addSession} editSession={editSession} />);
      case 'session':
        return sheet(panel.entry ? 'Edit session' : 'Log past session',
          <SessionForm entry={panel.entry} date={panel.date} log={log} commit={commit} warn={warn} />);
      case 'stats':
        return sheet('Reading stats', <Stats metrics={metrics} showHistory={showHistory} editGoal={() => open({ kind: 'goal' })} />);
      case 'goal':
        return sheet('Daily goal', <GoalForm goal={log.goal} commit={commit} />);
      case 'account':
        return user ? sheet('Account', <Account user={user} state={state} close={close} warn={warn} />)
          : sheet('Sign in or sign up', <SignIn />);
    }
  }

  return <>
    <button className="cmd-book" onClick={() => open({ kind: 'library' })}>
      <span>book</span> "{log.selected ? metrics.book.title : 'Choose a book'}"
    </button>
    <p className="muted">page {metrics.book.page}{metrics.book.total ? `/${metrics.book.total}` : ''}</p>
    <ReadingTimer log={log} commit={commit} blocked={!!panel} />
    {!log.timer && <PagePrompt metrics={metrics} last={last} sessions={log.sessions} commit={commit}
      later={() => setLast(undefined)} showHistory={showHistory} editSession={editSession} />}
    {!panel && error && <p className="danger" role="alert">{error}</p>}
    <div className="cmd-buttons between">
      <button onClick={() => showHistory()}>[history]</button>
      <button onClick={() => addSession()}>[+ log]</button>
      <button onClick={() => open({ kind: 'stats' })}>[stats]</button>
    </div>
    <div className="between cmd-report">
      <span>streak: {metrics.streak}d</span><span>week: {duration(metrics.weekTime)}</span>
    </div>
    <Heatmap metrics={metrics} weeks={21} showHistory={showHistory} />
    <AccountStatus user={user} state={state} onOpen={() => open({ kind: 'account' })} />
    {renderPanel()}
  </>;
}

export function App() {
  const user = useUser();
  if (user === undefined) return <p>Opening log…</p>;
  return <Tracker key={user?.id ?? 'guest'} user={user} />;
}
