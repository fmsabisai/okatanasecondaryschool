import React, { useState } from 'react';
import { Alert, Field } from './ui.jsx';
import { useSession } from '../context/SessionContext.jsx';
import { friendlyAuthError, validatePassword } from '../services/authService.js';
import { accountSecurity, hideAddress, usesInventedAddress } from '../services/usernames.js';

/** Username, Google email for a forgotten password, and the password itself. */
export default function AccountSecurity() {
  const { user, profile } = useSession();
  const [username, setUsername] = useState(profile.username || '');
  const [email, setEmail] = useState('');
  const [emailPassword, setEmailPassword] = useState('');
  const [passwords, setPasswords] = useState({ current: '', next: '', again: '' });
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  const recovery = !usesInventedAddress(user.email);

  const run = (work, done) => async (event) => {
    event.preventDefault();
    setBusy(true);
    setNote(null);
    try {
      await work();
      setNote({ tone: 'success', text: done() });
    } catch (error) {
      setNote({ tone: 'error', text: friendlyAuthError(error) });
    } finally {
      setBusy(false);
    }
  };

  const savePassword = async () => {
    const problem = validatePassword(passwords.next) || (passwords.next !== passwords.again ? 'The two new passwords are not the same.' : null);
    if (problem) throw new Error(problem);
    await accountSecurity.setPassword(passwords.current, passwords.next);
    setPasswords({ current: '', next: '', again: '' });
  };

  return (
    <section className="card stack">
      <h2>Sign-in and password</h2>
      <Alert tone={note?.tone} onDismiss={() => setNote(null)}>
        {note?.text}
      </Alert>
      <form className="form-grid form-grid--two" onSubmit={run(() => accountSecurity.setUsername(username, profile), () => `You can sign in with the username ${username.trim().toLowerCase()} now.`)}>
        <Field label="Username" hint="3 to 30 letters, digits, dots, dashes or underscores.">
          <input autoComplete="username" autoCapitalize="none" spellCheck={false} required value={username} onChange={(event) => setUsername(event.target.value)} />
        </Field>
        <div className="span-all">
          <button type="submit" className="button button--small" disabled={busy || username.trim().toLowerCase() === (profile.username || '')}>
            Save username
          </button>
        </div>
      </form>
      <form
        className="form-grid form-grid--two"
        onSubmit={run(
          () => accountSecurity.setRecoveryEmail(email, emailPassword, profile).then(() => setEmailPassword('')),
          () => `A link was sent to ${email.trim()}. Open it to finish; then sign in again.`
        )}
      >
        <h3 className="span-all">Google email for a forgotten password</h3>
        <p className="span-all muted small">
          {recovery ? `The link of “Forgot password” goes to ${hideAddress(user.email)}.` : 'You have not added one yet. Without it, a forgotten password cannot be recovered by yourself.'}
        </p>
        <Field label={recovery ? 'New Google email' : 'Your Google email'}>
          <input type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
        </Field>
        <Field label="Your current password">
          <input type="password" autoComplete="current-password" required value={emailPassword} onChange={(event) => setEmailPassword(event.target.value)} />
        </Field>
        <div className="span-all">
          <button type="submit" className="button button--small" disabled={busy}>
            Send the link
          </button>
        </div>
      </form>
      <form className="form-grid form-grid--two" onSubmit={run(savePassword, () => 'Your password was changed.')}>
        <h3 className="span-all">Change password</h3>
        <Field label="Current password">
          <input type="password" autoComplete="current-password" required value={passwords.current} onChange={(event) => setPasswords({ ...passwords, current: event.target.value })} />
        </Field>
        <Field label="New password" hint="At least 8 characters with letters and numbers.">
          <input type="password" autoComplete="new-password" required value={passwords.next} onChange={(event) => setPasswords({ ...passwords, next: event.target.value })} />
        </Field>
        <Field label="New password again">
          <input type="password" autoComplete="new-password" required value={passwords.again} onChange={(event) => setPasswords({ ...passwords, again: event.target.value })} />
        </Field>
        <div className="span-all">
          <button type="submit" className="button button--small" disabled={busy}>
            Change password
          </button>
        </div>
      </form>
    </section>
  );
}
