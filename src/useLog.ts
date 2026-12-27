import { useEffect, useRef, useState } from 'react';
import { createClient, type User } from '@supabase/supabase-js';
import { guestKey, readLocal, store, sync, validate, type Database, type SavedLog, type Snapshot } from './log.ts';
import type { ReadingLog } from './reading.ts';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const client = url && key
  ? createClient<Database>(url, key, { auth: { detectSessionInUrl: true } })
  : null;

export function useUser() {
  const [user, setUser] = useState<User | null | undefined>(client ? undefined : null);
  useEffect(() => {
    if (!client) return;
    const { data } = client.auth.onAuthStateChange((_, session) => setUser(session?.user ?? null));
    return () => data.subscription.unsubscribe();
  }, []);
  return user;
}

export function useLog(userId: string | undefined, editing: boolean) {
  const storageKey = userId ? `cmd.v1.${userId}` : guestKey;
  const [snapshot, setSnapshot] = useState(() => readLocal(storageKey));
  const [status, setStatus] = useState('Checking cloud…');
  const [conflict, setConflict] = useState<SavedLog | null>(null);
  const current = useRef(snapshot);
  const syncing = useRef<Snapshot | null>(null);

  function persist(changes: Partial<Omit<Snapshot, 'raw'>>) {
    const next = store(storageKey, current.current, changes);
    current.current = next;
    setSnapshot(next);
  }

  function save(log: ReadingLog) {
    validate(log);
    persist({ log, dirty: Boolean(userId) });
    if (userId) setStatus('Saved locally · sync pending');
  }

  useEffect(() => {
    if (editing) return;
    function reload(event?: StorageEvent) {
      if (event?.key && event.key !== storageKey) return;
      if (localStorage.getItem(storageKey) === current.current.raw) return;
      current.current = readLocal(storageKey);
      setSnapshot(current.current);
      setConflict(null);
    }
    reload();
    window.addEventListener('storage', reload);
    return () => window.removeEventListener('storage', reload);
  }, [storageKey, editing]);

  useEffect(() => {
    if (!client || !userId || conflict || editing) return;
    let active = true;
    async function refresh() {
      if (!client || !userId || document.hidden || !active) return;
      const before = current.current;
      // A newer edit can supersede a pending read, but writes must stay in order.
      if (syncing.current === before || syncing.current?.dirty) return;
      if (!navigator.onLine) return setStatus('Offline · saved on device');
      syncing.current = before;
      try {
        const result = await sync(client, userId, before);
        if (syncing.current !== before) return;
        if (result?.kind === 'conflict') {
          if (current.current.revision === before.revision) setConflict(result.cloud);
          return;
        }
        if (result?.kind === 'uploaded' && current.current.revision === before.revision) {
          // A second local edit may have landed while this write was in flight.
          persist({ revision: result.revision, dirty: current.current !== before });
        } else if (result?.kind === 'downloaded' && active && current.current === before) {
          persist(result.cloud);
        }
        if (!current.current.dirty) setStatus('Synced');
      } catch {
        if (syncing.current === before) setStatus('Sync failed · retrying automatically');
      } finally {
        if (syncing.current === before) syncing.current = null;
      }
    }
    refresh();
    const interval = setInterval(refresh, 30000);
    window.addEventListener('online', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      active = false;
      clearInterval(interval);
      window.removeEventListener('online', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [userId, snapshot, conflict, editing]);

  function resolve(local: boolean) {
    if (!conflict) return;
    const discarded = local ? conflict.log : snapshot.log;
    if (!confirm(`Replace the ${local ? 'cloud' : 'device'} log? Download a copy first if you need both.`)) return;
    localStorage.setItem(`${storageKey}.before-conflict`, JSON.stringify(discarded));
    persist(local ? { revision: conflict.revision } : { ...conflict, dirty: false });
    setConflict(null);
  }
  return { log: snapshot.log, dirty: snapshot.dirty, save, status, conflict, resolve };
}

export type LogState = ReturnType<typeof useLog>;
