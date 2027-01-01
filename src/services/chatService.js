/**
 * Live messaging and presence repository (Firebase Realtime Database).
 *
 * Data layout (enforced by database.rules.json):
 *   chats/{threadId}/meta                  { members: {uid: true}, names: {uid: name}, roles, context, lastMessage, updatedAt }
 *   chats/{threadId}/messages/{messageId}  { senderUid, senderName, text, sentAt }
 *   chats/{threadId}/reads/{uid}           last read time (ms)
 *   chats/{threadId}/typing/{uid}          true while typing
 *   userThreads/{uid}/{threadId}           { otherUid, otherName, otherRole, context, lastMessage, updatedAt, unread }
 *   presence/users/{uid}                   { state: 'online'|'offline', lastChanged }
 *   presence/public/{sessionId}            time the visitor connected (homepage "online now" counter)
 *
 * A thread id is the two member uids sorted and joined with "__", so a parent and
 * a teacher always share exactly one private thread and the security rules can
 * check membership from the id alone.
 */

import {
  ref,
  push,
  set,
  update,
  onValue,
  onDisconnect,
  query,
  orderByChild,
  limitToLast,
  serverTimestamp,
  increment,
  remove
} from 'firebase/database';
import { rtdb, DATA_BACKEND } from './firebase.js';
import { createRestChatRepository } from './rest/restChatRepository.js';

export const MAX_MESSAGE_LENGTH = 2000;

export function threadIdFor(uidA, uidB) {
  return [uidA, uidB].sort().join('__');
}

// How long a write may take before the person is told it did not go through. Without this,
// a browser that cannot reach the Realtime Database waits forever and "Send" seems to do nothing.
const WRITE_TIMEOUT_MS = 15000;

function withTimeout(promise, action) {
  let timer;
  const timeout = new Promise((resolve, reject) => {
    timer = setTimeout(
      () =>
        reject(
          new Error(
            `${action} took too long. The message service could not be reached: check the internet connection and try again. If it keeps happening, ask the school office to check that the Realtime Database is set up for the portal.`
          )
        ),
      WRITE_TIMEOUT_MS
    );
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function explain(error, action) {
  if (error && /permission[_ ]denied/i.test(`${error.code || ''} ${error.message || ''}`)) {
    return new Error(`${action} was refused by the message service (permission denied). Sign out and sign in again; if it continues, ask the school office to deploy the database rules (deploy.bat).`);
  }
  return error;
}

function randomSessionId() {
  const bytes = new Uint8Array(12);
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function createFirebaseChatRepository() {
  return {
    backend: 'firebase',

    async openThread({ me, other, context = '' }) {
      const threadId = threadIdFor(me.uid, other.uid);
      const now = Date.now();
      await withTimeout(update(ref(rtdb), {
        [`chats/${threadId}/meta/members/${me.uid}`]: true,
        [`chats/${threadId}/meta/members/${other.uid}`]: true,
        [`chats/${threadId}/meta/names/${me.uid}`]: me.name,
        [`chats/${threadId}/meta/names/${other.uid}`]: other.name,
        [`chats/${threadId}/meta/roles/${me.uid}`]: me.role || '',
        [`chats/${threadId}/meta/roles/${other.uid}`]: other.role || '',
        [`chats/${threadId}/meta/context`]: context,
        [`chats/${threadId}/meta/updatedAt`]: now,
        [`userThreads/${me.uid}/${threadId}/otherUid`]: other.uid,
        [`userThreads/${me.uid}/${threadId}/otherName`]: other.name,
        [`userThreads/${me.uid}/${threadId}/otherRole`]: other.role || '',
        [`userThreads/${me.uid}/${threadId}/context`]: context,
        [`userThreads/${me.uid}/${threadId}/updatedAt`]: now,
        [`userThreads/${other.uid}/${threadId}/otherUid`]: me.uid,
        [`userThreads/${other.uid}/${threadId}/otherName`]: me.name,
        [`userThreads/${other.uid}/${threadId}/otherRole`]: me.role || '',
        [`userThreads/${other.uid}/${threadId}/context`]: context,
        [`userThreads/${other.uid}/${threadId}/updatedAt`]: now
      }), 'Starting the conversation').catch((error) => {
        throw explain(error, 'Starting the conversation');
      });
      return threadId;
    },

    subscribeThreads(uid, callback, onError) {
      return onValue(
        ref(rtdb, `userThreads/${uid}`),
        (snapshot) => {
          const threads = [];
          snapshot.forEach((child) => {
            threads.push({ threadId: child.key, ...child.val() });
          });
          callback(threads.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)));
        },
        (error) => {
          console.error('Could not load conversations:', error);
          if (onError) onError(error);
        }
      );
    },

    subscribeMessages(threadId, callback, onError, maxMessages = 200) {
      return onValue(
        query(ref(rtdb, `chats/${threadId}/messages`), orderByChild('sentAt'), limitToLast(maxMessages)),
        (snapshot) => {
          const messages = [];
          snapshot.forEach((child) => {
            messages.push({ id: child.key, ...child.val() });
          });
          callback(messages);
        },
        (error) => {
          console.error('Could not load messages:', error);
          if (onError) onError(error);
        }
      );
    },

    /**
     * Sends one message. The message, the thread summary and both people's conversation
     * lists are written in a single atomic update, so a message is either fully sent or
     * not sent at all. Both conversation-list entries are written in full so the thread
     * shows for both people even if one of them never opened it before.
     */
    async sendMessage({ threadId, me, other, text }) {
      const trimmed = text.trim();
      if (!trimmed) return;
      if (trimmed.length > MAX_MESSAGE_LENGTH) {
        throw new Error(`Messages can be at most ${MAX_MESSAGE_LENGTH} characters.`);
      }
      const messageKey = push(ref(rtdb, `chats/${threadId}/messages`)).key;
      const now = Date.now();
      const preview = trimmed.length > 120 ? `${trimmed.slice(0, 117)}...` : trimmed;
      const changes = {
        [`chats/${threadId}/messages/${messageKey}`]: {
          senderUid: me.uid,
          senderName: me.name,
          text: trimmed,
          sentAt: now
        },
        [`chats/${threadId}/meta/members/${me.uid}`]: true,
        [`chats/${threadId}/meta/members/${other.uid}`]: true,
        [`chats/${threadId}/meta/lastMessage`]: preview,
        [`chats/${threadId}/meta/updatedAt`]: now,
        [`chats/${threadId}/reads/${me.uid}`]: now,
        [`chats/${threadId}/typing/${me.uid}`]: false,
        [`userThreads/${me.uid}/${threadId}/otherUid`]: other.uid,
        [`userThreads/${me.uid}/${threadId}/otherName`]: other.name || 'Contact',
        [`userThreads/${me.uid}/${threadId}/lastMessage`]: preview,
        [`userThreads/${me.uid}/${threadId}/updatedAt`]: now,
        [`userThreads/${me.uid}/${threadId}/unread`]: 0,
        [`userThreads/${other.uid}/${threadId}/otherUid`]: me.uid,
        [`userThreads/${other.uid}/${threadId}/otherName`]: me.name,
        [`userThreads/${other.uid}/${threadId}/otherRole`]: me.role || '',
        [`userThreads/${other.uid}/${threadId}/lastMessage`]: preview,
        [`userThreads/${other.uid}/${threadId}/updatedAt`]: now,
        [`userThreads/${other.uid}/${threadId}/unread`]: increment(1)
      };
      await withTimeout(update(ref(rtdb), changes), 'Sending the message').catch((error) => {
        throw explain(error, 'Sending the message');
      });
    },

    /** Calls back with true while this browser is connected to the Realtime Database. */
    subscribeConnection(callback) {
      return onValue(ref(rtdb, '.info/connected'), (snapshot) => callback(snapshot.val() === true));
    },

    async markRead(threadId, uid) {
      await update(ref(rtdb), {
        [`chats/${threadId}/reads/${uid}`]: Date.now(),
        [`userThreads/${uid}/${threadId}/unread`]: 0
      });
    },

    subscribeReads(threadId, callback) {
      return onValue(ref(rtdb, `chats/${threadId}/reads`), (snapshot) => callback(snapshot.val() || {}));
    },

    async setTyping(threadId, uid, typing) {
      const typingRef = ref(rtdb, `chats/${threadId}/typing/${uid}`);
      await set(typingRef, Boolean(typing));
      if (typing) {
        onDisconnect(typingRef).set(false);
      }
    },

    subscribeTyping(threadId, callback) {
      return onValue(ref(rtdb, `chats/${threadId}/typing`), (snapshot) => callback(snapshot.val() || {}));
    },

    /** Marks a signed-in user online and automatically offline when the tab closes. */
    startPresence(uid) {
      const presenceRef = ref(rtdb, `presence/users/${uid}`);
      const connectedRef = ref(rtdb, '.info/connected');
      const unsubscribe = onValue(connectedRef, (snapshot) => {
        if (snapshot.val() !== true) return;
        onDisconnect(presenceRef)
          .set({ state: 'offline', lastChanged: serverTimestamp() })
          .then(() => set(presenceRef, { state: 'online', lastChanged: serverTimestamp() }))
          .catch((error) => console.warn('Presence not recorded:', error.message));
      });
      return async () => {
        unsubscribe();
        try {
          await set(presenceRef, { state: 'offline', lastChanged: serverTimestamp() });
        } catch (error) {
          // Signing out revokes write access; the onDisconnect handler covers this case.
        }
      };
    },

    subscribeUserPresence(uid, callback) {
      return onValue(ref(rtdb, `presence/users/${uid}`), (snapshot) => callback(snapshot.val() || { state: 'offline' }));
    },

    /** Registers this browser tab as a visitor for the public "online now" counter. */
    trackPublicVisitor() {
      const sessionId = randomSessionId();
      const visitorRef = ref(rtdb, `presence/public/${sessionId}`);
      const connectedRef = ref(rtdb, '.info/connected');
      const unsubscribe = onValue(connectedRef, (snapshot) => {
        if (snapshot.val() !== true) return;
        onDisconnect(visitorRef)
          .remove()
          .then(() => set(visitorRef, serverTimestamp()))
          .catch((error) => console.warn('Visitor counter unavailable:', error.message));
      });
      return () => {
        unsubscribe();
        remove(visitorRef).catch(() => {});
      };
    },

    subscribePublicVisitorCount(callback) {
      return onValue(
        ref(rtdb, 'presence/public'),
        (snapshot) => callback(snapshot.exists() ? snapshot.size : 0),
        () => callback(null)
      );
    }
  };
}

export const chat = DATA_BACKEND === 'rest' ? createRestChatRepository() : createFirebaseChatRepository();
export default chat;
