import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { authRepository } from '../services/authService.js';
import { chat } from '../services/chatService.js';
import { rolesOf, primaryRole } from '../services/roles.js';

export const SessionContext = createContext({
  status: 'loading',
  user: null,
  profile: null,
  role: '',
  roles: [],
  actor: null
});

/**
 * Holds the signed-in person for the whole application.
 *   roles  every role the account holds (a teacher can also be a parent, and so on)
 *   role   the highest-ranking of those roles ('' while signed out or not provisioned)
 *   actor  { uid, displayName, email, role } — passed to repository write methods
 *          so every write is attributed in the audit log.
 */
export function SessionProvider({ children }) {
  const [session, setSession] = useState({ status: 'loading', user: null, profile: null, claimsRole: '' });

  useEffect(() => authRepository.subscribeSession(setSession), []);

  // Live presence for signed-in users (shown as "online" in teacher/parent chat).
  useEffect(() => {
    if (session.status !== 'signedIn' || !session.user) return undefined;
    const stop = chat.startPresence(session.user.uid);
    return () => {
      stop();
    };
  }, [session.status, session.user?.uid]);

  const value = useMemo(() => {
    const roles = rolesOf(session.profile);
    const role = primaryRole(roles);
    const actor = session.user
      ? {
          uid: session.user.uid,
          email: session.user.email,
          displayName: (session.profile && session.profile.displayName) || session.user.displayName || session.user.email,
          role,
          roles
        }
      : null;
    return { ...session, role, roles, actor };
  }, [session]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  return useContext(SessionContext);
}
