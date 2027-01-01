import React, { useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { portalsFor } from '../../services/roles.js';
import { asset } from '../../utils/asset.js';
import { useSession } from '../../context/SessionContext.jsx';
import { authRepository, friendlyAuthError, ROLE_HOME, validatePassword } from '../../services/authService.js';
import { Alert, Field, Spinner } from '../../components/ui.jsx';
import { SchoolCrest } from '../../components/Navbar.jsx';
import { demo, isDemo } from '../../services/demo.js';
import { PEOPLE } from '../../data/people.js';

/* In the demo: one tap writes the username; the password is on the card from the principal. */
const DEMO_USERS = { principal: 'demo.principal', admin: 'demo.office', teacher: 'demo.teacher1', learner: 'demo.learner1', lrc: 'demo.lrc1', parent: 'demo.parent1', hostel: 'demo.hostel', starter: 'default_teacher' };

export default function Login() {
  const { status, role, roles, profile } = useSession();
  const location = useLocation();
  const [mode, setMode] = useState('signin');
  const [email, setEmail] = useState(() => (isDemo ? demo.takeUsername() : ''));
  const [demoOn, setDemoOn] = useState(false);
  useEffect(() => (isDemo ? undefined : demo.subscribe((state) => setDemoOn(Boolean(state.on)))), []);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [message, setMessage] = useState('');
  const [bootstrapOpen, setBootstrapOpen] = useState(false);
  const [setup, setSetup] = useState({ displayName: '', email: '', phone: '', password: '', confirm: '' });

  useEffect(() => {
    authRepository
      .getBootstrapStatus()
      .then((result) => setBootstrapOpen(!result.completed))
      .catch(() => setBootstrapOpen(false));
  }, []);

  if (status === 'loading') return <Spinner label="Checking your account" />;
  if (status === 'signedIn' && profile && ROLE_HOME[role]) {
    const from = location.state && location.state.from;
    const target = from && portalsFor(roles).some((portal) => from.startsWith(portal.path)) ? from : ROLE_HOME[role];
    return <Navigate to={target} replace />;
  }

  const switchMode = (next) => {
    setMode(next);
    setProblem('');
    setMessage('');
  };

  const handleSignIn = async (event) => {
    event.preventDefault();
    setBusy(true);
    setProblem('');
    if (!isDemo && /^demo\./i.test(email.trim())) {
      if (demoOn) demo.enter(email.trim().toLowerCase());
      else setProblem('This is a demo username, and the demo mode is off. The principal can switch it on.');
      setBusy(false);
      return;
    }
    try {
      await authRepository.signIn(email, password);
    } catch (error) {
      setProblem(friendlyAuthError(error));
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async (event) => {
    event.preventDefault();
    setBusy(true);
    setProblem('');
    try {
      const address = await authRepository.sendPasswordReset(email);
      setMessage(`A link to choose a new password was sent to ${address}, if that address belongs to an account. Look in the inbox and in the spam folder.`);
    } catch (error) {
      setProblem(error.code === 'auth/invalid-credential' ? 'There is no account with that username. Check the spelling, or type your email address.' : friendlyAuthError(error));
    } finally {
      setBusy(false);
    }
  };

  const handleSetup = async (event) => {
    event.preventDefault();
    setProblem('');
    const passwordProblem = validatePassword(setup.password);
    if (passwordProblem) {
      setProblem(passwordProblem);
      return;
    }
    if (setup.password !== setup.confirm) {
      setProblem('The two passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      await authRepository.bootstrapPrincipal(setup);
      setBootstrapOpen(false);
    } catch (error) {
      setProblem(friendlyAuthError(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="auth-page">
      <section className="auth-card">
        <div className="auth-card__brand">
          <SchoolCrest size={56} />
          <div>
            <h1>{isDemo ? 'Okatana demo' : 'Okatana portal'}</h1>
            <p>{isDemo ? 'Sign in with a user from your card' : 'Teachers · Learners · Parents · Principal'}</p>
          </div>
        </div>

        {status === 'signedIn' && !profile && (
          <Alert tone="warning">
            You are signed in, but your portal account has not been set up by the school yet. Please contact the school office.{' '}
            <button type="button" className="link-button" onClick={() => authRepository.signOut()}>
              Sign out
            </button>
          </Alert>
        )}

        <div className="segmented" role="tablist" aria-label="Login options">
          <button type="button" role="tab" aria-selected={mode === 'signin'} className={mode === 'signin' ? 'is-active' : ''} onClick={() => switchMode('signin')}>
            Sign in
          </button>
          <button type="button" role="tab" aria-selected={mode === 'reset'} className={mode === 'reset' ? 'is-active' : ''} onClick={() => switchMode('reset')}>
            Forgot password
          </button>
          {bootstrapOpen && (
            <button type="button" role="tab" aria-selected={mode === 'setup'} className={mode === 'setup' ? 'is-active' : ''} onClick={() => switchMode('setup')}>
              First-time setup
            </button>
          )}
        </div>

        <Alert tone="error" onDismiss={() => setProblem('')}>
          {problem}
        </Alert>
        <Alert tone="success">{message}</Alert>

        {isDemo && mode === 'signin' && (
          <div className="demo-pick" role="group" aria-label="Who do you want to be?">
            {PEOPLE.map((person) => (
              <button key={person.id} type="button" className={`chip ${email === DEMO_USERS[person.id] ? 'is-active' : ''}`} onClick={() => setEmail(DEMO_USERS[person.id])}>
                {person.name}
              </button>
            ))}
          </div>
        )}

        {mode === 'signin' && (
          <form onSubmit={handleSignIn} className="form-grid">
            <Field label="Username or email address">
              <input autoComplete="username" autoCapitalize="none" spellCheck={false} required value={email} onChange={(event) => setEmail(event.target.value)} />
            </Field>
            <Field label="Password">
              <input type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
            </Field>
            <button type="submit" className="button button--block" disabled={busy}>
              {busy ? 'Signing in…' : 'Sign in'}
            </button>
            {!isDemo && <p className="muted small">Teachers, the first time: sign in with the username and default password from the principal's office, and have the personal code from your email ready.{' '}
              <a href={asset('guides/teachers-first-sign-in.pdf')} target="_blank" rel="noreferrer">
                Guide with pictures
              </a>
              . Other accounts are created by the office.</p>}
          </form>
        )}

        {demoOn && !isDemo && mode === 'signin' && (
          <div className="demo-offer">
            <div>
              <strong>Just trying it out?</strong>
              <p>The demo has invented people and marks. You need a demo card from the principal.</p>
            </div>
            <button type="button" className="button button--small" onClick={() => demo.enter()}>
              Open the demo
            </button>
          </div>
        )}

        {mode === 'reset' && (
          <form onSubmit={handleReset} className="form-grid">
            <Field label="Username or email address" hint="A link to choose a new password is sent to your email address. Teachers: to the Google email you added.">
              <input autoComplete="username" autoCapitalize="none" spellCheck={false} required value={email} onChange={(event) => setEmail(event.target.value)} />
            </Field>
            <button type="submit" className="button button--block" disabled={busy}>
              {busy ? 'Sending…' : 'Send reset link'}
            </button>
          </form>
        )}

        {mode === 'setup' && bootstrapOpen && (
          <form onSubmit={handleSetup} className="form-grid">
            <Alert tone="info">
              This one-time step creates the principal (super administrator) account. It disappears permanently once completed, so do it
              straight after the first deployment.
            </Alert>
            <Field label="Principal's full name">
              <input required value={setup.displayName} onChange={(event) => setSetup({ ...setup, displayName: event.target.value })} />
            </Field>
            <Field label="Email address">
              <input type="email" required value={setup.email} onChange={(event) => setSetup({ ...setup, email: event.target.value })} />
            </Field>
            <Field label="Phone (optional)">
              <input type="tel" value={setup.phone} onChange={(event) => setSetup({ ...setup, phone: event.target.value })} />
            </Field>
            <Field label="Password" hint="At least 8 characters with letters and numbers.">
              <input type="password" autoComplete="new-password" required value={setup.password} onChange={(event) => setSetup({ ...setup, password: event.target.value })} />
            </Field>
            <Field label="Confirm password">
              <input type="password" autoComplete="new-password" required value={setup.confirm} onChange={(event) => setSetup({ ...setup, confirm: event.target.value })} />
            </Field>
            <button type="submit" className="button button--block" disabled={busy}>
              {busy ? 'Creating account…' : 'Create principal account'}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
