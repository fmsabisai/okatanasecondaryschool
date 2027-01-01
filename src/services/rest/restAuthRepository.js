/**
 * REST implementation of the authentication repository for the Hostinger stack.
 * Interface identical to createFirebaseAuthRepository() in ../authService.js.
 *
 * Expected endpoints (see docs/HOSTINGER_MIGRATION.md):
 *   POST /auth/login                 { email, password }   -> { token, user, profile }
 *   POST /auth/logout
 *   GET  /auth/session                                      -> { user, profile }
 *   POST /auth/password-reset        { email }
 *   POST /auth/verify-email                                 (sends a verification email)
 *   GET  /auth/bootstrap                                    -> { completed }
 *   POST /auth/bootstrap             { displayName, email, password, phone } -> { token, user, profile }
 *   GET  /users                                             -> [profile]
 *   POST /users                      provision payload      -> { uid }
 *   PATCH /users/:uid                changes
 *   PUT  /users/:uid/role            { role }
 *   POST /learners/:id/guardians     { parentUid }
 *   DELETE /learners/:id/guardians/:parentUid
 *   PATCH /me                        { displayName, phone, photoURL }
 */

import { api, liveQuery, setSessionToken, getSessionToken } from './restClient.js';

function actorPayload(actor) {
  return { uid: actor.uid, displayName: actor.displayName || actor.email, role: actor.role || '' };
}

export function createRestAuthRepository() {
  const listeners = new Set();
  let currentSession = { status: 'loading', user: null, profile: null, claimsRole: '' };
  let sessionPoll = null;

  function publish(session) {
    currentSession = session;
    listeners.forEach((listener) => listener(session));
  }

  async function loadSession() {
    if (!getSessionToken()) {
      publish({ status: 'signedOut', user: null, profile: null, claimsRole: '' });
      return;
    }
    try {
      const payload = await api.get('/auth/session');
      publish({
        status: 'signedIn',
        user: payload.user,
        profile: payload.profile,
        claimsRole: payload.profile ? payload.profile.role : ''
      });
    } catch (error) {
      setSessionToken(null);
      publish({ status: 'signedOut', user: null, profile: null, claimsRole: '' });
    }
  }

  return {
    backend: 'rest',

    subscribeSession(callback) {
      listeners.add(callback);
      callback(currentSession);
      if (listeners.size === 1) {
        loadSession();
        // Re-check the session every minute so role changes and disabled accounts take effect.
        sessionPoll = window.setInterval(loadSession, 60000);
      }
      return () => {
        listeners.delete(callback);
        if (listeners.size === 0 && sessionPoll) {
          window.clearInterval(sessionPoll);
          sessionPoll = null;
        }
      };
    },

    async signIn(email, password) {
      const payload = await api.post('/auth/login', { email: email.trim(), password });
      setSessionToken(payload.token);
      publish({ status: 'signedIn', user: payload.user, profile: payload.profile, claimsRole: payload.profile ? payload.profile.role : '' });
      return payload.user;
    },

    async signOut() {
      try {
        await api.post('/auth/logout');
      } finally {
        setSessionToken(null);
        publish({ status: 'signedOut', user: null, profile: null, claimsRole: '' });
      }
    },

    async sendPasswordReset(email) {
      await api.post('/auth/password-reset', { email: email.trim() });
    },

    async sendVerificationEmail() {
      await api.post('/auth/verify-email');
    },

    async refreshUser() {
      await loadSession();
      return currentSession.user;
    },

    async getBootstrapStatus() {
      return api.get('/auth/bootstrap');
    },

    async bootstrapPrincipal(input) {
      const payload = await api.post('/auth/bootstrap', input);
      setSessionToken(payload.token);
      publish({ status: 'signedIn', user: payload.user, profile: payload.profile, claimsRole: 'principal' });
      return { uid: payload.user.uid };
    },

    async provisionUser(input, actor) {
      return api.post('/users', { ...input, actor: actorPayload(actor) });
    },

    subscribeUsers(callback, onError) {
      return liveQuery('/users', callback, onError, (payload) =>
        (Array.isArray(payload) ? payload : payload.items || []).sort((a, b) => String(a.displayName).localeCompare(String(b.displayName)))
      );
    },

    async saveAccount(target, changes, actor) {
      await api.patch(`/users/${encodeURIComponent(target.uid)}/account`, { ...changes, actor: actorPayload(actor) });
    },

    async setUserRole(target, role, actor) {
      await api.put(`/users/${encodeURIComponent(target.uid)}/account`, { roles: [role], actor: actorPayload(actor) });
    },

    async updateUser(targetUid, changes, actor) {
      await api.patch(`/users/${encodeURIComponent(targetUid)}`, { ...changes, actor: actorPayload(actor) });
    },

    async linkParentToLearner(parent, learner, actor) {
      await api.post(`/learners/${encodeURIComponent(learner.id)}/guardians`, {
        parentUid: parent.uid,
        parentName: parent.displayName,
        actor: actorPayload(actor)
      });
    },

    async unlinkParentFromLearner(parent, learner, actor) {
      await api.delete(`/learners/${encodeURIComponent(learner.id)}/guardians/${encodeURIComponent(parent.uid)}?actorUid=${encodeURIComponent(actor.uid)}`);
    },

    async updateOwnProfile(changes) {
      await api.patch('/me', changes);
      await loadSession();
    }
  };
}
