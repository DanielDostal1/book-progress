import { useEffect, useRef, useState } from 'react';
import type { Commit } from './log.ts';
import { dayKey, elapsedSeconds, formatClock, id, type ReadingLog, type Timer } from './reading.ts';

function Clock({ timer }: { timer: Timer }) {
  const [seconds, setSeconds] = useState(() => elapsedSeconds(timer));
  useEffect(() => {
    function tick() {
      if (!document.hidden) setSeconds(elapsedSeconds(timer));
    }
    const interval = setInterval(tick, 500);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [timer]);
  return <span className={seconds >= 3600 ? 'time long' : 'time'} role="timer">{formatClock(seconds)}</span>;
}

export function ReadingTimer({ log, commit, blocked }: { log: ReadingLog; commit: Commit; blocked: boolean }) {
  const action = useRef<HTMLButtonElement>(null);
  const { timer } = log;

  useEffect(() => {
    if (blocked) return;
    function keyboard(event: KeyboardEvent) {
      if (event.code !== 'Space' || event.target !== document.body) return;
      event.preventDefault();
      if (!event.repeat) action.current?.click();
    }
    document.addEventListener('keydown', keyboard);
    return () => document.removeEventListener('keydown', keyboard);
  }, [blocked]);

  function toggle() {
    if (!timer) return commit({ timer: { date: dayKey(), start: Date.now(), book: log.selected } });
    const entry = { id: id(), book: timer.book, date: timer.date, seconds: Math.max(1, elapsedSeconds(timer)) };
    commit({ timer: null, sessions: [...log.sessions, entry] }, entry.id);
  }

  return <>
    <div className="cmd-time">
      {timer ? <Clock key={timer.start} timer={timer} /> : <span className="time" role="timer">00:00</span>}
    </div>
    <button ref={action} onClick={toggle} className="cmd-action" aria-keyshortcuts="Space">
      <span>$ {timer ? 'stop' : 'read'}</span><kbd>space</kbd>
    </button>
  </>;
}
