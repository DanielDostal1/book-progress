import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { Commit } from './log.ts';
import type { Metrics } from './metrics.ts';
import { amount, dateText, duration, fullDate, monthName, shift } from './reading.ts';
import { Icon, Tool } from './ui.tsx';

const longDate = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'long', day: 'numeric' });
const steps: Record<string, number> = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 };

function level(seconds: number) {
  if (!seconds) return 0;
  return seconds < 600 ? 1 : seconds < 1200 ? 2 : seconds < 1800 ? 3 : 4;
}

type HeatmapProps = {
  metrics: Metrics;
  showHistory: (filter: string) => void;
  weeks: number;
  end?: string;
  weekdays?: boolean;
};

export function Heatmap({ metrics, showHistory, weeks, end = metrics.week[6], weekdays }: HeatmapProps) {
  const [cursor, setCursor] = useState(0);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const days = useMemo(() => {
    const first = shift(end, 1 - weeks * 7);
    return Array.from({ length: weeks * 7 }, (_, index) => {
      const date = shift(first, index);
      const seconds = metrics.days.get(date) ?? 0;
      const label = `${longDate.format(new Date(`${date}T12:00`))}, ${seconds ? duration(seconds) : 'no sessions'}`;
      const month = index % 7 === 0 && Number(date.slice(-2)) <= 7 && index < (weeks - 1) * 7
        ? dateText(date, { month: 'short' }) : null;
      return { date, label, month, seconds };
    });
  }, [end, weeks, metrics.days]);

  function move(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const step = steps[event.key];
    if (!step) return;
    event.preventDefault();
    buttons.current[index + step]?.focus();
  }

  return <div className="heatmap" style={{ '--weeks': weeks } as React.CSSProperties}>
    <div className="months">
      {days.map(({ month, date }, index) => month &&
        <span key={date} style={{ gridColumn: `${index / 7 + 1} / span 2` }}>{month}</span>)}
    </div>
    {weekdays && <div className="weekdays" aria-hidden="true">
      <span>Mon</span><span /><span>Wed</span><span /><span>Fri</span><span /><span>Sun</span>
    </div>}
    <div className="map" role="group" aria-label="Reading time by date. Arrow keys move between days.">
      {days.map(({ date, label, seconds }, index) => date > metrics.today ? <span key={date} /> :
        <button key={date} className={`cell heat${level(seconds)}`} title={label} aria-label={label}
          aria-current={date === metrics.today ? 'date' : undefined}
          ref={node => { buttons.current[index] = node; }}
          tabIndex={index === cursor ? 0 : -1}
          onKeyDown={event => move(event, index)}
          onFocus={() => setCursor(index)}
          onClick={() => showHistory(date)} />)}
    </div>
  </div>;
}

const categories = [['seconds', 'Time'], ['days', 'Days'], ['pages', 'Pages']] as const;
type Metric = typeof categories[number][0];

function BestMonths({ metrics, showHistory }: Pick<HeatmapProps, 'metrics' | 'showHistory'>) {
  const [metric, setMetric] = useState<Metric>('seconds');
  const months = metrics.months.filter(row => row[metric] > 0).sort((a, b) => b[metric] - a[metric]);
  return <>
    <h3>Best months</h3>
    <div className="segments">
      {categories.map(([key, text]) => <button key={key} aria-pressed={metric === key} onClick={() => setMetric(key)}>
        {text}
      </button>)}
    </div>
    {!months.length && <p className="muted">No entries for this measure yet.</p>}
    {months.map(row => <button key={row.key} className="rank" onClick={() => showHistory(row.key)}>
      <span className="between">{monthName(row.key)}
        <b>{metric === 'seconds' ? duration(row.seconds) : amount(row[metric], metric === 'days' ? 'day' : 'page')}</b>
      </span>
      <span className="track"><span style={{ width: `${row[metric] * 100 / months[0][metric]}%` }} /></span>
    </button>)}
  </>;
}

const reportWeeks = 14;
type StatsProps = Pick<HeatmapProps, 'metrics' | 'showHistory'> & { editGoal: () => void };

export function Stats({ metrics, showHistory, editGoal }: StatsProps) {
  const [offset, setOffset] = useState(0);
  const end = shift(metrics.week[6], -7 * offset);
  const first = shift(end, 1 - reportWeeks * 7);
  const older = metrics.entries.some(entry => entry.date < first);
  return <>
    <div className="summary">
      <div><b>{metrics.streak}</b><small>Day streak</small></div>
      <div><b>{metrics.longest}</b><small>Best streak</small></div>
      <div><b>{metrics.days.size}</b><small>Days read</small></div>
    </div>
    <button className="line" onClick={editGoal}>
      <Icon name="target" /> Today: {duration(metrics.daily)} of {metrics.goal}m <Icon name="edit" size={16} />
    </button>
    <div className="between">
      <strong>{fullDate(first)} to {fullDate(end > metrics.today ? metrics.today : end)}</strong>
      <div className="tools">
        {older && <Tool label="Earlier dates" icon="prev" onClick={() => setOffset(offset + reportWeeks)} />}
        {offset > 0 && <Tool label="Later dates" icon="next" onClick={() => setOffset(offset - reportWeeks)} />}
      </div>
    </div>
    <Heatmap key={end} metrics={metrics} showHistory={showHistory} weeks={reportWeeks} end={end} weekdays />
    <div className="legend">No reading {[0, 1, 2, 3, 4].map(level => <i key={level} className={`heat${level}`} />)} 30+ min</div>
    <BestMonths metrics={metrics} showHistory={showHistory} />
    <h3>All time</h3>
    <div className="summary">
      <div><b>{duration(metrics.seconds)}</b><small>Reading time</small></div>
      <div><b>{metrics.pages}</b><small>Pages</small></div>
      <div><b>{metrics.wpm ?? '—'}</b><small>Est. WPM</small></div>
    </div>
    <p>Any saved session counts toward your streak. It continues through yesterday until you read today. Speed uses the words per page for each book and sessions with known page counts.</p>
  </>;
}

export function GoalForm({ goal, commit }: { goal: number; commit: Commit }) {
  return <form onSubmit={event => {
    event.preventDefault();
    commit({ goal: Number(new FormData(event.currentTarget).get('goal')) });
  }}>
    <label>Minutes per day<input required type="number" inputMode="numeric" min="1" max="1440" name="goal" defaultValue={goal} /></label>
    <button className="submit">Set goal</button>
  </form>;
}
