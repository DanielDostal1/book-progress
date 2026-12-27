import { useState, type SubmitEvent } from 'react';
import type { User } from '@supabase/supabase-js';
import { guestKey, importGuest, readLocal, validate, type Warn } from './log.ts';
import { client, type LogState } from './useLog.ts';
import { errorMessage } from './ui.tsx';

const emailCodes = import.meta.env.VITE_EMAIL_CODES === 'true';

export function SignIn() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!client || busy) return;
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      if (email) {
        const token = String(fields.get('code')).trim();
        const { error } = await client.auth.verifyOtp({ email, token, type: 'email' });
        if (error) throw error;
      } else {
        const address = String(fields.get('email')).trim();
        const { error } = await client.auth.signInWithOtp({ email: address });
        if (error) throw error;
        setEmail(address);
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  if (email && !emailCodes) return <>
    <p role="status">Check {email} for your sign-in link. Open it in the same browser to access your guest log.</p>
    <button className="line" onClick={() => setEmail('')}>Change email or resend</button>
  </>;
  return <form onSubmit={submit}>
    {email ? <>
      <label>Enter the code sent to {email}
        <input required name="code" inputMode="numeric" autoComplete="one-time-code" />
      </label>
      <button type="button" className="inline" disabled={busy} onClick={() => setEmail('')}>Change email or resend</button>
    </> : <>
      <p>We’ll email a sign-in {emailCodes ? 'code' : 'link'} and create an account if you’re new. You can import this device’s guest log after signing in.</p>
      {!emailCodes && <p className="muted">During setup, email sign-in is limited to project team members. Guest mode is open to everyone.</p>}
      <label>Email<input type="email" name="email" required autoComplete="email" /></label>
    </>}
    <button className="submit" disabled={busy}>{busy ? 'Please wait…' : email ? 'Verify code' : emailCodes ? 'Send code' : 'Send link'}</button>
    {error && <p role="alert" className="danger">{error}</p>}
  </form>;
}

type AccountProps = { user: User; state: LogState; close: () => void; warn: Warn };

export function Account({ user, state, close, warn }: AccountProps) {
  const { log, save, status, conflict, resolve, dirty } = state;
  const guest = readLocal(guestKey).log;
  function copy() {
    try {
      validate(guest);
      save(importGuest(log, guest));
      close();
    } catch (e) { warn(errorMessage(e)); }
  }
  async function signOut() {
    if (!client) return;
    if (dirty && !confirm('Changes are pending. They will stay on this device until you sign back in. Sign out?')) return;
    try {
      const { error } = await client.auth.signOut({ scope: 'local' });
      if (error) throw error;
    } catch (e) { warn(errorMessage(e)); }
  }
  return <>
    <p>{user.email}</p>
    {conflict ? <>
      <p role="alert">Both logs changed. Choose which version to keep. This replaces the other version.</p>
      {[log, conflict.log].map((item, i) => <div key={i}>
        <p>{i ? 'Cloud' : 'Device'}: {item.books.length} books, {item.sessions.length} sessions.
          {' '}<a download={i ? 'cloud.json' : 'device.json'} href={'data:application/json,' + encodeURIComponent(JSON.stringify(item))}>Download</a></p>
        <button className="line" onClick={() => {
          try { resolve(!i); close(); } catch (e) { warn(errorMessage(e)); }
        }}>Keep {i ? 'cloud' : 'device'} version</button>
      </div>)}
    </> : <>
      <p>{status}</p>
      {(guest.books.length > 0 || guest.sessions.length > 0 || guest.timer) && <>
        <p>Guest log: {guest.books.length} books, {guest.sessions.length} sessions. Copy new entries to this account? The guest copy stays on this device.</p>
        <button className="submit" onClick={copy} disabled={status !== 'Synced'}>Import guest log</button>
      </>}
    </>}
    <p className="muted">Signing out leaves a copy of your reading history on this device.</p>
    <button className="line" onClick={signOut}>Sign out</button>
  </>;
}

export function AccountStatus({ user, state, onOpen }: { user: User | null; state: LogState; onOpen: () => void }) {
  return <footer className="muted">
    {user ? <div className="between">
      <span role="status">{state.conflict ? 'Sync conflict' : state.status}</span>
      <button onClick={onOpen}>{state.conflict ? '[resolve]' : '[account]'}</button>
    </div> : <>
      <p>Guest mode · Saved only on this device. Clearing site data or losing your device can erase your reading history.</p>
      {client && <button onClick={onOpen}>[sign in or sign up to sync]</button>}
    </>}
  </footer>;
}
