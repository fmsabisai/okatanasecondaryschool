import React, { useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useSession } from '../../context/SessionContext.jsx';
import { authRepository, friendlyAuthError, ROLE_HOME, validatePassword } from '../../services/authService.js';
import { Alert, Field, Spinner } from '../../components/ui.jsx';
import { SchoolCrest } from '../../components/Navbar.jsx';

export default function Login() {
  const { status, role, profile } = useSession();
  const location = useLocation();
  const [mode, setMode] = useState('signin');
  const [email, setEmail] = useState('');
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
    const target = from && from.startsWith(ROLE_HOME[role]) ? from : ROLE_HOME[role];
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
      await authRepository.sendPasswordReset(email);
      setMessage(`If an account exists for ${email}, a password reset link has been sent. Check your inbox and spam folder.`);
    } catch (error) {
      if (error.code === 'auth/user-not-found') {
        setMessage(`If an account exists for ${email}, a password reset link has been sent. Check your inbox and spam folder.`);
      } else {
        setProblem(friendlyAuthError(error));
      }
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
            <h1>Okatana portal</h1>
            <p>Teachers · Learners · Parents · Principal</p>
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

        {mode === 'signin' && (
          <form onSubmit={handleSignIn} className="form-grid">
            <Field label="Email address">
              <input type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} />
            </Field>
            <Field label="Password">
              <input type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
            </Field>
            <button type="submit" className="button button--block" disabled={busy}>
              {busy ? 'Signing in…' : 'Sign in'}
            </button>
            <p className="muted small">Accounts are created by the principal's office. There is no public sign-up.</p>
          </form>
        )}

        {mode === 'reset' && (
          <form onSubmit={handleReset} className="form-grid">
            <Field label="Email address" hint="We will email you a link to choose a new password.">
              <input type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} />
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
