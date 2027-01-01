import React, { useState } from 'react';
import { Navigate, useLocation, Link } from 'react-router-dom';
import { useSession } from '../context/SessionContext.jsx';
import { authRepository, friendlyAuthError, ROLE_HOME } from '../services/authService.js';
import { Spinner, Alert } from './ui.jsx';

/**
 * Guards a portal route.
 *   roles                 roles allowed to see the page
 *   requireVerifiedEmail  blocks the page until the account email is verified
 *                         (parents: the school only releases learner data to verified guardians)
 *   requireVerifiedEmailFor  roles that need a verified email on this page. The check applies
 *                         when every allowed role the account holds is in this list, so on the
 *                         Student & Family portal parents must verify while learners need not.
 *
 * The browser-side guard is for navigation only; the same rules are enforced on the
 * server by firestore.rules and database.rules.json.
 */
export default function ProtectedRoute({ roles, requireVerifiedEmail = false, requireVerifiedEmailFor = [], children }) {
  const { status, role, roles: userRoles, user, profile, error } = useSession();
  const location = useLocation();
  const [message, setMessage] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);

  if (status === 'loading') {
    return <Spinner label="Checking your account" />;
  }

  if (status !== 'signedIn') {
    return <Navigate to="/portal/login" replace state={{ from: location.pathname }} />;
  }

  if (!profile) {
    return (
      <main className="page container section narrow">
        <h1>Your account is not set up yet</h1>
        <Alert tone="warning">
          {error ||
            'You are signed in, but the school has not finished setting up your portal account. Please contact the school office on 065 221 310 or info@okatanass.com.'}
        </Alert>
        <button type="button" className="button" onClick={() => authRepository.signOut()}>
          Sign out
        </button>
      </main>
    );
  }

  if (role === 'disabled') {
    return (
      <main className="page container section narrow">
        <h1>Account disabled</h1>
        <Alert tone="error">This portal account has been disabled. Please contact the school office if you think this is a mistake.</Alert>
        <button type="button" className="button" onClick={() => authRepository.signOut()}>
          Sign out
        </button>
      </main>
    );
  }

  if (!userRoles.some((held) => roles.includes(held))) {
    const ownHome = ROLE_HOME[role];
    return ownHome ? <Navigate to={ownHome} replace /> : <Navigate to="/portal/login" replace />;
  }

  const heldAllowedRoles = userRoles.filter((held) => roles.includes(held));
  const verificationNeeded =
    requireVerifiedEmail || (requireVerifiedEmailFor.length > 0 && heldAllowedRoles.every((held) => requireVerifiedEmailFor.includes(held)));

  if (verificationNeeded && !user.emailVerified) {
    const resend = async () => {
      setBusy(true);
      setProblem('');
      try {
        await authRepository.sendVerificationEmail();
        setMessage(`A new verification link was sent to ${user.email}. Open it, then press "I have verified my email".`);
      } catch (sendError) {
        setProblem(friendlyAuthError(sendError));
      } finally {
        setBusy(false);
      }
    };
    const recheck = async () => {
      setBusy(true);
      setProblem('');
      try {
        const refreshed = await authRepository.refreshUser();
        if (!refreshed || !refreshed.emailVerified) {
          setProblem('Your email address is not verified yet. Open the link in the email from the school, then try again.');
        } else {
          window.location.reload();
        }
      } catch (checkError) {
        setProblem(friendlyAuthError(checkError));
      } finally {
        setBusy(false);
      }
    };
    return (
      <main className="page container section narrow">
        <p className="eyebrow">One more step</p>
        <h1>Verify your email address</h1>
        <p>
          To protect learners' information, the school only shows results and attendance to parents who have confirmed the email
          address registered with the school: <strong>{user.email}</strong>.
        </p>
        <Alert tone="success">{message}</Alert>
        <Alert tone="error">{problem}</Alert>
        <div className="button-row">
          <button type="button" className="button" onClick={recheck} disabled={busy}>
            I have verified my email
          </button>
          <button type="button" className="button button--ghost" onClick={resend} disabled={busy}>
            Send the link again
          </button>
          <Link to="/" className="button button--ghost">
            Back to the website
          </Link>
        </div>
      </main>
    );
  }

  return children;
}
