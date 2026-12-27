import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { blank } from '../src/reading.ts';
import { example } from './fixtures/example.ts';
import { guestKey, importGuest, migrate, readBackup, readLocal, store, sync, validate, type Database } from '../src/log.ts';

test('guest transfers preserve reading history and reject invalid files and running timers', () => {
  const log = example('2026-12-27');
  assert.deepEqual(readBackup(JSON.stringify(log)), log);
  assert.throws(() => readBackup('{}'), /Invalid reading log/);
  const timer = { start: 12345, book: log.selected, date: '2026-12-27' };
  assert.throws(() => readBackup(JSON.stringify({ ...log, timer })), /Stop the timer/);
});

test('Folio history survives migration and repeated guest imports', () => {
  const book = { id: '1-2', title: 'Book', author: '', initial: 5, total: 250, density: 250 };
  const date = '2026-12-27';
  const old = { books: [book], selected: book.id, timer: { date, since: null, milliseconds: 3000 },
    sessions: [{ date, seconds: 60, pages: 10, book: book.id }] };
  const guest = migrate(old);
  const merged = importGuest(importGuest(blank(), guest), guest);
  assert.equal(validate(merged).book.page, 15);
  assert.equal(merged.sessions.length, 2);
  assert.equal(merged.sessions[1].seconds, 3);
  assert.equal(old.sessions[0].pages, 10);
});

test('rejects invalid records at storage and sync boundaries', () => {
  const log = example('2026-12-27');
  validate(log);
  log.sessions[0].id = '"><script>';
  assert.throws(() => validate(log), /Invalid reading log/);
  assert.throws(() => validate(null), /Invalid reading log/);
  assert.throws(() => validate({ ...blank(), selected: 'missing' }), /Invalid reading log/);
  assert.throws(() => validate({ ...blank(), timer: { date: '2026-12-27', book: null, start: '1' } }), /Invalid reading log/);
});

test('existing guest data stays isolated and a stale tab cannot overwrite it', t => {
  const saved = { log: { ...blank(), sample: false, sessions: [
    { id: 'old', date: '2026-12-27', book: null, seconds: 45, count: null }
  ] }, dirty: false, revision: 0 };
  const values = new Map([[guestKey, JSON.stringify(saved)]]);
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value)
    }
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  });
  const original = readLocal(guestKey);
  assert.equal(validate(original.log).seconds, 45);
  assert.deepEqual(readLocal('cmd.v1.account').log, blank());
  const updated = store(guestKey, original, { log: { ...original.log, goal: 45 } });
  assert.throws(() => store(guestKey, original, { log: blank() }), /another tab/);
  assert.deepEqual(readLocal(guestKey), updated);
});

function mockClient(fetch: typeof globalThis.fetch) {
  return createClient<Database>('https://reading.example.com', 'sb_publishable_test', {
    auth: { persistSession: false, autoRefreshToken: false }, global: { fetch }
  });
}

test('stale device cannot overwrite a newer revision', async () => {
  const cloud = { log: example('2026-12-27'), revision: 3 };
  const requests: string[] = [];
  const client = mockClient(async (url, init) => {
    const params = new URL(String(url)).searchParams;
    requests.push(`${init?.method} ${params.get('user_id')} ${params.get('revision')}`);
    return Response.json(init?.method === 'PATCH' ? [] : [cloud]);
  });
  const snapshot = { log: blank(), revision: 2, dirty: true };
  assert.deepEqual(await sync(client, 'owner', snapshot), { kind: 'conflict', cloud });
  assert.deepEqual(requests, ['PATCH eq.owner eq.2', 'GET eq.owner null']);
  assert.equal(snapshot.dirty, true);
});

test('first upload uses insert and preserves a competing initial upload', async () => {
  const cloud = { log: blank(), revision: 1 };
  const client = mockClient(async (_, init) => {
    if (init?.method === 'POST') {
      assert.deepEqual(JSON.parse(String(init.body)), { ...cloud, user_id: 'owner' });
      return Response.json({ code: '23505' }, { status: 409 });
    }
    return Response.json([cloud]);
  });
  const result = await sync(client, 'owner', { log: blank(), revision: 0, dirty: true });
  assert.deepEqual(result, { kind: 'conflict', cloud });
});

test('successful sync uploads only local edits and pulls newer revisions', async () => {
  const pending = { log: blank(), revision: 1, dirty: true };
  const cloud = { log: example('2026-12-27'), revision: 3 };
  const client = mockClient(async (_, init) => {
    if (init?.method === 'PATCH') {
      assert.deepEqual(JSON.parse(String(init.body)), { log: pending.log, revision: 2 });
      return Response.json([{ revision: 2 }]);
    }
    return Response.json([cloud]);
  });
  assert.deepEqual(await sync(client, 'owner', pending), { kind: 'uploaded', revision: 2 });
  const clean = { ...pending, revision: 2, dirty: false };
  assert.deepEqual(await sync(client, 'owner', clean), { kind: 'downloaded', cloud });
  assert.equal(await sync(client, 'owner', { ...clean, ...cloud }), null);
});
