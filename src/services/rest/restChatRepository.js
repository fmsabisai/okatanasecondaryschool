/**
 * REST implementation of the messaging and presence repository for the Hostinger stack.
 * Interface identical to createFirebaseChatRepository() in ../chatService.js.
 * Conversations refresh through the shared liveQuery() mechanism (Server-Sent Events
 * with polling fallback), which gives near-real-time delivery on standard hosting.
 */

import { api, liveQuery } from './restClient.js';

function threadIdFor(uidA, uidB) {
  return [uidA, uidB].sort().join('__');
}

function randomSessionId() {
  const bytes = new Uint8Array(12);
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function createRestChatRepository() {
  return {
    backend: 'rest',

    async openThread({ me, other, context = '' }) {
      const threadId = threadIdFor(me.uid, other.uid);
      await api.put(`/chats/${encodeURIComponent(threadId)}`, { me, other, context });
      return threadId;
    },

    subscribeThreads(uid, callback, onError) {
      return liveQuery(`/users/${encodeURIComponent(uid)}/threads`, callback, onError, (payload) =>
        (Array.isArray(payload) ? payload : payload.items || []).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
      );
    },

    subscribeMessages(threadId, callback, onError, maxMessages = 200) {
      return liveQuery(`/chats/${encodeURIComponent(threadId)}/messages?limit=${maxMessages}`, callback, onError, (payload) =>
        Array.isArray(payload) ? payload : payload.items || []
      );
    },

    async sendMessage({ threadId, me, other, text }) {
      const trimmed = text.trim();
      if (!trimmed) return;
      await api.post(`/chats/${encodeURIComponent(threadId)}/messages`, {
        senderUid: me.uid,
        senderName: me.name,
        recipientUid: other.uid,
        text: trimmed
      });
    },

    /** Calls back with true while the browser is online (the REST server is reached over normal HTTPS). */
    subscribeConnection(callback) {
      const report = () => callback(typeof navigator === 'undefined' ? true : navigator.onLine !== false);
      report();
      window.addEventListener('online', report);
      window.addEventListener('offline', report);
      return () => {
        window.removeEventListener('online', report);
        window.removeEventListener('offline', report);
      };
    },

    async markRead(threadId, uid) {
      await api.put(`/chats/${encodeURIComponent(threadId)}/reads/${encodeURIComponent(uid)}`, {});
    },

    subscribeReads(threadId, callback) {
      return liveQuery(`/chats/${encodeURIComponent(threadId)}/reads`, callback, null, (payload) => payload || {});
    },

    async setTyping(threadId, uid, typing) {
      await api.put(`/chats/${encodeURIComponent(threadId)}/typing/${encodeURIComponent(uid)}`, { typing: Boolean(typing) });
    },

    subscribeTyping(threadId, callback) {
      return liveQuery(`/chats/${encodeURIComponent(threadId)}/typing`, callback, null, (payload) => payload || {});
    },

    startPresence(uid) {
      const beat = () => api.put(`/presence/users/${encodeURIComponent(uid)}`, { state: 'online' }).catch(() => {});
      beat();
      const timer = window.setInterval(beat, 45000);
      return async () => {
        window.clearInterval(timer);
        await api.put(`/presence/users/${encodeURIComponent(uid)}`, { state: 'offline' }).catch(() => {});
      };
    },

    subscribeUserPresence(uid, callback) {
      return liveQuery(`/presence/users/${encodeURIComponent(uid)}`, callback, null, (payload) => payload || { state: 'offline' });
    },

    trackPublicVisitor() {
      const sessionId = randomSessionId();
      const beat = () => api.put(`/presence/public/${sessionId}`, {}).catch(() => {});
      beat();
      const timer = window.setInterval(beat, 45000);
      return () => {
        window.clearInterval(timer);
        api.delete(`/presence/public/${sessionId}`).catch(() => {});
      };
    },

    subscribePublicVisitorCount(callback) {
      return liveQuery('/presence/public/count', (payload) => callback(payload), () => callback(null), (payload) =>
        typeof payload === 'number' ? payload : payload && typeof payload.count === 'number' ? payload.count : 0
      );
    }
  };
}
