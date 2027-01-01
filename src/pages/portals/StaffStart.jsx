import React, { useEffect, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Alert, Avatar, Field, Spinner } from '../../components/ui.jsx';
import AccountSecurity from '../../components/AccountSecurity.jsx';
import { SchoolCrest } from '../../components/Navbar.jsx';
import { useSession } from '../../context/SessionContext.jsx';
import { authRepository, friendlyAuthError } from '../../services/authService.js';
import { ROLES, ROLE_HOME, designationLabel } from '../../services/roles.js';
import { CODE_LENGTH, cleanCode, showCode, staffAccounts } from '../../services/staffAccounts.js';
import { asset } from '../../utils/asset.js';
import { useStaffPhoto } from '../../services/staffPhotos.js';
import { cleanUsername, isSharedPassword, usernameProblem, usesInventedAddress } from '../../services/usernames.js';

function SignOut() {
  return (
    <button type="button" className="link-button" onClick={() => authRepository.signOut()}>
      Sign out
    </button>
  );
}

const STEPS = ['Code', 'Is this you?', 'Sign-in', 'Forgotten password'];

/** The card of one teacher, like a school card: it shows whose account is being made. */
function OwnCard({ person, small = false }) {
  const schoolPhoto = useStaffPhoto(person.name);
  const photo = person.photo || schoolPhoto;
  if (small) {
    return (
      <div className="start-who">
        <Avatar name={person.name} photoURL={photo} size={40} />
        <span>
          The account of <strong>{person.name}</strong>
        </span>
      </div>
    );
  }
  const post = person.designations.map(designationLabel).join(', ') || 'Teacher';
  const facts = [
    ['Position', post],
    ['Subjects', person.subjects.join(', ')],
    ['Department', person.designations.length ? '' : person.department],
    ['Class teacher of', person.classTeacher]
  ].filter((fact) => fact[1]);
  return (
    <div className="start-card">
      <div className="start-card__band">Okatana Secondary School</div>
      <Avatar name={person.name} photoURL={photo} size={100} />
      <p className="start-card__name">{person.name}</p>
      <dl className="detail-list">
        {facts.map(([label, value]) => (
          <React.Fragment key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </React.Fragment>
        ))}
      </dl>
    </div>
  );
}

const suggestion = (name) => name.toLowerCase().normalize('NFD').replace(/[^a-z\s]/g, '').trim().split(/\s+/).join('.').slice(0, 30);

/** Free, taken or wrong, while the teacher types. */
function useUsername(value) {
  const [state, setState] = useState({ tone: '', text: '' });
  useEffect(() => {
    const problem = usernameProblem(value);
    if (problem) {
      setState({ tone: value ? 'bad' : '', text: value ? problem : '' });
      return undefined;
    }
    setState({ tone: '', text: 'Checking…' });
    let live = true;
    const timer = window.setTimeout(
      () =>
        staffAccounts.isFree(value).then(
          (free) => live && setState(free ? { tone: 'good', text: `“${cleanUsername(value)}” is free.` } : { tone: 'bad', text: `“${cleanUsername(value)}” is taken. Try another one.` }),
          () => live && setState({ tone: '', text: '' })
        ),
      350
    );
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [value]);
  return state;
}

/** The first time: the personal code, a check that it is the right person, and an own sign-in. */
function MakeAccount() {
  const [step, setStep] = useState(0);
  const [typed, setTyped] = useState('');
  const [person, setPerson] = useState(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [email, setEmail] = useState('');
  const [wrong, setWrong] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const heading = useRef(null);
  const moved = useRef(false);
  const name = useUsername(username);
  const rules = [
    ['At least 8 characters', password.length >= 8],
    ['A letter and a number', /[A-Za-z]/.test(password) && /[0-9]/.test(password)],
    ['Not the default password', password.length > 0 && !isSharedPassword(password)]
  ];

  // After every step the heading is read out, and the keyboard starts at the top of the new step.
  useEffect(() => {
    if (moved.current) heading.current?.focus();
    moved.current = true;
  }, [step, wrong]);

  const go = (next) => {
    setProblem('');
    setStep(next);
  };

  const open = async (event) => {
    event.preventDefault();
    setBusy(true);
    setProblem('');
    try {
      const found = await staffAccounts.openCode(typed);
      setPerson(found);
      setUsername(suggestion(found.name));
      setStep(1);
    } catch (error) {
      setProblem(friendlyAuthError(error));
    } finally {
      setBusy(false);
    }
  };

  const notMe = () => {
    setPerson(null);
    setTyped('');
    setUsername('');
    setStep(0);
    setWrong(true);
  };

  const finish = async (recovery) => {
    setBusy(true);
    setProblem('');
    try {
      await staffAccounts.claim({ person, username, password, email: recovery });
      // The new account is signed in now, and the page moves on to the Teacher Hub.
    } catch (error) {
      setProblem(friendlyAuthError(error));
      setBusy(false);
    }
  };

  const title = (text) => (
    <h2 ref={heading} tabIndex={-1} className="start-title">
      {text}
    </h2>
  );
  const error = (
    <Alert tone="error" onDismiss={() => setProblem('')}>
      {problem}
    </Alert>
  );

  if (wrong) {
    return (
      <div className="stack">
        {title('This is not your code')}
        <p>Nothing was changed. Tell the principal’s office, and ask them to email you your own code.</p>
        <button type="button" className="button button--block" onClick={() => setWrong(false)}>
          Type another code
        </button>
        <SignOut />
      </div>
    );
  }

  return (
    <div className="stack">
      <div className="start-steps">
        <span>
          Step {step + 1} of {STEPS.length}
        </span>
        <ol aria-hidden="true">
          {STEPS.map((item, index) => (
            <li key={item} className={index <= step ? 'is-done' : ''} />
          ))}
        </ol>
      </div>

      {step === 0 && (
        <form className="form-grid" onSubmit={open}>
          {title('Type your personal code')}
          <Field label="Code from your email" hint="8 letters and numbers. The principal’s office sent it to your okatanass.com address. It opens only your own account.">
            <input className="start-code" autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="ABCD-2345" required value={typed} onChange={(event) => setTyped(event.target.selectionStart < event.target.value.length ? event.target.value : showCode(cleanCode(event.target.value)))} />
          </Field>
          {error}
          <button type="submit" className="button button--block" disabled={busy || cleanCode(typed).length < CODE_LENGTH}>
            {busy ? 'Looking…' : 'Continue'}
          </button>
          <p className="muted small">
            <a href={asset('guides/teachers-first-sign-in.pdf')} target="_blank" rel="noreferrer">
              Open the guide with pictures
            </a>
            . No code yet? Ask the principal’s office to email you a new one. <SignOut />
          </p>
        </form>
      )}

      {step === 1 && person && (
        <>
          {title('Is this you?')}
          <OwnCard person={person} />
          <button type="button" className="button button--block" onClick={() => go(2)}>
            Yes, I am {person.name}
          </button>
          <button type="button" className="button button--ghost button--block" onClick={notMe}>
            No, this is not me
          </button>
          <p className="muted small">Is a subject or the class wrong? Go on, and tell the principal’s office. They can correct it later.</p>
        </>
      )}

      {step === 2 && (
        <form
          className="form-grid"
          onSubmit={(event) => {
            event.preventDefault();
            if (name.tone === 'good' && rules.every((rule) => rule[1])) go(3);
          }}
        >
          <OwnCard person={person} small />
          {title('Choose how you sign in')}
          <div>
            <Field label="Username" hint="This is a suggestion. You can change it.">
              <input autoComplete="username" autoCapitalize="none" spellCheck={false} required value={username} onChange={(event) => setUsername(event.target.value)} />
            </Field>
            <p className={`start-check ${name.tone ? `is-${name.tone}` : ''}`} role="status">
              {name.text}
            </p>
          </div>
          <div>
            <Field label="Password" hint="Only for you. Never use the default password.">
              <input type={show ? 'text' : 'password'} autoComplete="new-password" autoCapitalize="none" spellCheck={false} required value={password} onChange={(event) => setPassword(event.target.value)} />
            </Field>
            <label className="checkbox">
              <input type="checkbox" checked={show} onChange={(event) => setShow(event.target.checked)} />
              Show the password
            </label>
            <ul className="start-rules">
              {rules.map(([text, met]) => (
                <li key={text} className={met ? 'is-good' : ''}>
                  {text}
                  <span className="sr-only">{met ? ': done' : ': not yet'}</span>
                </li>
              ))}
            </ul>
          </div>
          <button type="submit" className="button button--block" disabled={name.tone !== 'good' || !rules.every((rule) => rule[1])}>
            Continue
          </button>
          <button type="button" className="link-button" onClick={() => go(1)}>
            Back
          </button>
        </form>
      )}

      {step === 3 && (
        <form
          className="form-grid"
          onSubmit={(event) => {
            event.preventDefault();
            finish(email);
          }}
        >
          <OwnCard person={person} small />
          {title('If you forget your password')}
          <p>We send a link to your Google email, and you choose a new password yourself. Nobody else sees this address.</p>
          <Field label="Your Google email" hint={email.includes('@') ? `The link will go to ${email.trim().toLowerCase()}. Is every letter right?` : 'For example name@gmail.com'}>
            <input type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} required value={email} onChange={(event) => setEmail(event.target.value)} />
          </Field>
          {error}
          <button type="submit" className="button button--block" disabled={busy}>
            {busy ? 'Making your account…' : 'Make my account'}
          </button>
          <button type="button" className="button button--ghost button--block" disabled={busy} onClick={() => finish('')}>
            Skip for now
          </button>
          <p className="muted small">If you skip this and forget your password, you have to start again with an empty account. You can add the address later under My profile.</p>
          <button type="button" className="link-button" disabled={busy} onClick={() => go(2)}>
            Back
          </button>
        </form>
      )}
    </div>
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
