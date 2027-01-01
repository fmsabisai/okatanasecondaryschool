import React, { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Alert, Field, Spinner } from '../../components/ui.jsx';
import AccountSecurity from '../../components/AccountSecurity.jsx';
import { SchoolCrest } from '../../components/Navbar.jsx';
import { useSession } from '../../context/SessionContext.jsx';
import { authRepository, friendlyAuthError } from '../../services/authService.js';
import { ROLES, ROLE_HOME } from '../../services/roles.js';
import { staffAccounts } from '../../services/staffAccounts.js';
import { usesInventedAddress } from '../../services/usernames.js';

function SignOut() {
  return (
    <button type="button" className="link-button" onClick={() => authRepository.signOut()}>
      Sign out
    </button>
  );
}

/** The first time: who are you, and which username and password do you want? */
function MakeAccount() {
  const [roster, setRoster] = useState(null);
  const [claims, setClaims] = useState([]);
  const [form, setForm] = useState({ person: '', username: '', password: '', again: '', email: '', emailAgain: '' });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  useEffect(() => staffAccounts.subscribeRoster(setRoster, () => setRoster([])), []);
  useEffect(() => staffAccounts.subscribeClaims(setClaims, () => setClaims([])), []);
  const set = (field) => (event) => setForm({ ...form, [field]: event.target.value });
  if (!roster) return <Spinner label="Loading the list of teachers" />;
  const free = roster.filter((person) => !person.uid && !claims.some((claim) => claim.id === person.id));

  const submit = async (event) => {
    event.preventDefault();
    setProblem('');
    if (form.password !== form.again) return setProblem('The two passwords are not the same.');
    if (form.email.trim().toLowerCase() !== form.emailAgain.trim().toLowerCase()) return setProblem('The two email addresses are not the same.');
    setBusy(true);
    try {
      await staffAccounts.claim({ person: roster.find((item) => item.id === form.person), username: form.username, password: form.password, email: form.email });
    } catch (error) {
      setProblem(friendlyAuthError(error));
      setBusy(false);
    }
    return undefined;
  };

  return (
    <form className="form-grid" onSubmit={submit}>
      <p>Welcome. You signed in with the shared first sign-in. Make your own username and password now; from then on you use only those.</p>
      <Field label="Your name" hint="Not in the list? Your name was taken already, or the principal’s office still has to add it.">
        <select required value={form.person} onChange={set('person')}>
          <option value="">Choose your name</option>
          {free.map((person) => (
            <option key={person.id} value={person.id}>
              {person.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="New username" hint="3 to 30 letters, digits, dots, dashes or underscores.">
        <input autoComplete="username" autoCapitalize="none" spellCheck={false} required value={form.username} onChange={set('username')} />
      </Field>
      <Field label="New password" hint="At least 8 characters with letters and numbers, and not the shared one.">
        <input type="password" autoComplete="new-password" required value={form.password} onChange={set('password')} />
      </Field>
      <Field label="New password again">
        <input type="password" autoComplete="new-password" required value={form.again} onChange={set('again')} />
      </Field>
      <Field label="Your Google email" hint="Only for you: when you forget your password, the link to choose a new one goes there. You can also add it later.">
        <input type="email" autoComplete="email" value={form.email} onChange={set('email')} />
      </Field>
      {form.email && (
        <Field label="Your Google email again">
          <input type="email" autoComplete="off" required value={form.emailAgain} onChange={set('emailAgain')} />
        </Field>
      )}
      <Alert tone="error" onDismiss={() => setProblem('')}>
        {problem}
      </Alert>
      <button type="submit" className="button button--block" disabled={busy}>
        {busy ? 'Making your account…' : 'Make my account'}
      </button>
      <p className="muted small">
        <SignOut />
      </p>
    </form>
  );
}

export default function StaffStart() {
  const { status, role, user, profile } = useSession();
  if (status === 'loading') return <Spinner label="Checking your account" />;
  if (status !== 'signedIn' || !profile) return <Navigate to="/portal/login" replace />;
  if (role !== ROLES.STARTER && role !== ROLES.PENDING) return <Navigate to={ROLE_HOME[role] || '/portal/login'} replace />;
  const pending = role === ROLES.PENDING;
  return (
    <main className="auth-page">
      <div className="stack auth-start">
        <section className="auth-card">
          <div className="auth-card__brand">
            <SchoolCrest size={56} />
            <div>
              <h1>{pending ? 'Almost done' : 'Make your own account'}</h1>
              <p>{pending ? profile.displayName : 'Teachers of Okatana Secondary School'}</p>
            </div>
          </div>
          {pending ? (
            <div className="stack">
              <p>
                Your username is <strong>{profile.username}</strong>. The principal’s office now confirms that it is you. This page opens your Teacher Hub by itself when that is done; you can also sign in again later.
              </p>
              {!usesInventedAddress(user.email) && !user.emailVerified && <p className="muted small">A mail was sent to your Google email. Open the link in it, so that you know the address is right.</p>}
              <p>
                <SignOut />
              </p>
            </div>
          ) : (
            <MakeAccount />
          )}
        </section>
        {pending && <AccountSecurity />}
      </div>
    </main>
  );
}
