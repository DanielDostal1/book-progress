import { useState, type ChangeEvent, type SubmitEvent } from 'react';
import { readBackup, type Commit, type Warn } from './log.ts';
import type { Metrics } from './metrics.ts';
import { goodreadsBooks, id, type Book, type ReadingLog } from './reading.ts';
import { errorMessage, Icon, Tool } from './ui.tsx';

type LibraryProps = {
  metrics: Metrics;
  commit: Commit;
  editBook: (id?: string) => void;
  importBooks: () => void;
  transfer?: () => void;
};

export function Library({ metrics, commit, editBook, importBooks, transfer }: LibraryProps) {
  const [search, setSearch] = useState('');
  const query = search.trim().toLowerCase();
  const books = [...metrics.books.values()].filter(b => `${b.title} ${b.author}`.toLowerCase().includes(query));
  return <>
    <div className="between">
      <button className="inline" onClick={() => editBook()}><Icon name="plus" size={18} /> Add book</button>
      <button className="inline" onClick={importBooks}>Import Goodreads</button>
    </div>
    {transfer && <button className="line" onClick={transfer}>Transfer guest log</button>}
    {metrics.running && <p className="muted">Stop the timer to switch books.</p>}
    {metrics.books.size > 8 && <input type="search" aria-label="Search library" placeholder="Search title or author"
      value={search} onChange={event => setSearch(event.currentTarget.value)} />}
    {books.map(({ id, title, author, page, total }) => <div className="shelf-item" key={id ?? ''}>
      <button className="entry" disabled={metrics.running} onClick={() => commit({ selected: id })}>
        <span>{title}
          <small>{id
            ? `${author ? `${author}, ` : ''}Page ${page}${total ? ` of ${total}` : ''}`
            : 'Track time without choosing a title'}</small>
        </span>
        {id === metrics.book.id && <Icon name="check" />}
      </button>
      {id && <Tool label={`Edit ${title}`} icon="edit" onClick={() => editBook(id)} />}
    </div>)}
    {!books.length && <p className="muted">No matching books.</p>}
  </>;
}

export function TransferLog({ log, commit, warn }: { log: ReadingLog; commit: Commit; warn: Warn }) {
  const [backup, setBackup] = useState<ReadingLog>();
  if (log.timer) return <p>Stop your timer before transferring your log.</p>;
  async function load(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    setBackup(undefined);
    warn('');
    if (!file) return;
    try {
      if (file.size > 10 * 1024 * 1024) throw Error('Choose a reading log under 10 MB.');
      const text = await file.text();
      if (input.files?.[0] === file) setBackup(readBackup(text));
    } catch { warn('Choose a valid reading log exported with the timer stopped.'); }
  }
  return <>
    <p>Save your history to a file. On the new site, open Library → Transfer guest log and select that file.</p>
    <a className="line" download="reading-log.json" href={'data:application/json,' + encodeURIComponent(JSON.stringify(log))}>Download guest log</a>
    {log.books.length || log.sessions.length ? <p className="muted">Import is available in an empty guest library.</p> :
      <>
        <label>Import guest log<input type="file" accept=".json,application/json" onChange={load} /></label>
        {backup && <button className="submit" onClick={() => commit(backup)}>
          Import {backup.books.length} books and {backup.sessions.length} sessions
        </button>}
      </>}
  </>;
}

type BookFormProps = { book?: Book; log: ReadingLog; commit: Commit; warn: Warn };

export function BookForm({ book, log, commit, warn }: BookFormProps) {
  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const next: Book = {
      id: book?.id ?? id(),
      title: String(fields.get('title')).trim(),
      author: String(fields.get('author')).trim(),
      initial: Number(fields.get('initial')),
      total: Number(fields.get('total')) || null,
      density: Number(fields.get('density'))
    };
    if (!next.title) return warn('Enter a book title.');
    if (next.total && next.initial > next.total) return warn('Starting page cannot exceed book length.');
    const books = book ? log.books.map(b => b.id === book.id ? next : b) : [next, ...log.books];
    commit({ books, selected: log.timer || book ? log.selected : next.id });
  }
  function remove() {
    if (!book) return;
    if (log.timer?.book === book.id) return warn('Stop the timer before removing this book.');
    if (confirm('Delete this book and all its sessions?')) commit({
      books: log.books.filter(b => b.id !== book.id),
      sessions: log.sessions.filter(s => s.book !== book.id),
      selected: log.selected === book.id ? null : log.selected
    });
  }

  return <form onSubmit={submit}>
    <label>Title<input name="title" defaultValue={book?.title} required pattern=".*\S.*" maxLength={300} autoComplete="off" /></label>
    <label>Author (optional)<input name="author" defaultValue={book?.author} maxLength={250} /></label>
    <div className="columns">
      <label>Starting page<input name="initial" type="number" inputMode="numeric" min="0" max="999999" placeholder="0" defaultValue={book?.initial || ''} /></label>
      <label>Book length<input name="total" type="number" inputMode="numeric" min="1" max="999999" placeholder="Optional" defaultValue={book?.total ?? ''} /></label>
    </div>
    <details>
      <summary>Reading speed</summary>
      <label>Words per page<input name="density" type="number" inputMode="numeric" min="1" max="10000" defaultValue={book?.density ?? 250} required /></label>
    </details>
    <button className="submit">{book ? 'Save changes' : 'Add book'}</button>
    {book && <button className="danger" type="button" onClick={remove}>Delete book</button>}
  </form>;
}

export function ImportBooks({ books, commit, warn }: { books: Book[]; commit: Commit; warn: Warn }) {
  const [additions, setAdditions] = useState<Book[] | null>(null);
  async function read(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    setAdditions(null);
    warn('');
    if (!file) return;
    try {
      if (file.size > 20 * 1024 * 1024) throw Error('Choose a file smaller than 20 MB.');
      const text = await file.text();
      if (input.files?.[0] === file) setAdditions(goodreadsBooks(text, books).map(b => ({ ...b, id: id() })));
    } catch (e) { warn(errorMessage(e)); }
  }
  return <>
    <p>Select your <a href="https://www.goodreads.com/review/import" target="_blank" rel="noreferrer">Goodreads export</a>. Existing books are skipped.</p>
    <label>CSV file<input type="file" accept=".csv,text/csv" onChange={read} /></label>
    <p role="status">{additions && `New books: ${additions.length}`}</p>
    <button className="submit" disabled={!additions?.length} onClick={() => additions && commit({ books: [...additions, ...books] })}>Import books</button>
  </>;
}
