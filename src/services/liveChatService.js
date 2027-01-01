/**
 * Live chat rooms: the whole school, staff room, parents and staff, hostel, and one room for each class.
 *
 * The messages run through the Realtime Database, which is made for this and does not use up the
 * daily reading allowance of Firestore. The Realtime Database does not know who is a teacher or a
 * learner; Firestore does. So each room has a long random key in Firestore (chatRooms/{roomId}),
 * which the rules give only to the people who belong in the room, and the messages are kept under
 * that key. Names and roles are never taken from a message: they come from chatCards/{uid}, and
 * the rules compare a card with the account of its owner.
 *
 *   Firestore  chatRooms/{roomId}   { key, closed, hidden: [messageId], muted: [uid] }
 *              chatCards/{uid}      { name, role, detail }
 *   Realtime   rooms/{key}/messages/{id}  { by, text, at, re? }
 *              rooms/{key}/last           { at, by }
 *              rooms/{key}/online/{uid}   true while the room is open in a browser
 *              rooms/{key}/typing/{uid}   true while typing
 */
import { arrayRemove, arrayUnion, doc, getDoc, onSnapshot, runTransaction, setDoc, updateDoc } from 'firebase/firestore';
import { equalTo, limitToLast, onDisconnect, onValue, orderByChild, push, query, ref, remove, serverTimestamp, set, update } from 'firebase/database';
import { db, rtdb } from './firebase.js';

export const MAX_LIVE_LENGTH = 1000;
const newKey = () => Array.from(window.crypto.getRandomValues(new Uint8Array(24)), (byte) => byte.toString(16).padStart(2, '0')).join('');
const cards = new Map();

const STAFF = ['principal', 'admin', 'teacher', 'hostel'];
export const isStaffRole = (role) => STAFF.includes(role);

/** The rooms somebody belongs to. The same list is in firestore.rules (mayEnterRoom). */
export function roomsFor({ roles, learner, classes }) {
  const has = (...wanted) => wanted.some((role) => roles.includes(role));
  const rooms = [{ id: 'school', name: 'Whole school', who: 'Everybody with an account' }];
  if (has(...STAFF)) rooms.push({ id: 'staff', name: 'Staff room', who: 'Principal, teachers, hostel and office' });
  if (has(...STAFF, 'parent')) rooms.push({ id: 'parents', name: 'Parents and staff', who: 'Parents and all staff' });
  if (has(...STAFF) || (learner && learner.boarder)) rooms.push({ id: 'hostel', name: 'Hostel', who: 'Boarders and staff' });
  if (has('principal', 'admin', 'teacher')) classes.forEach((item) => rooms.push({ id: `class-${item.id}`, name: `Class ${item.name}`, who: 'Learners of the class and teachers', group: 'Classes' }));
  else if (learner && learner.classId) rooms.push({ id: `class-${learner.classId}`, name: `Class ${learner.className}`, who: 'My class and teachers', group: 'Classes' });
  return rooms;
}

export const liveChat = {
  /** Keeps my own card in step with my account. */
  async saveCard({ uid, name, role, detail = '' }) {
    const cardRef = doc(db, 'chatCards', uid);
    const old = (await getDoc(cardRef)).data();
    const card = { name, role, detail };
    if (!old || old.name !== name || old.role !== role || old.detail !== detail) await setDoc(cardRef, card);
    cards.set(uid, Promise.resolve(card));
  },

  /** { name, role, detail } of a person, or null. Looked up once. */
  card(uid) {
    if (!cards.has(uid)) {
      cards.set(
        uid,
        getDoc(doc(db, 'chatCards', uid)).then(
          (snapshot) => snapshot.data() || null,
          () => {
            cards.delete(uid);
            return null;
          }
        )
      );
    }
    return cards.get(uid);
  },

  /** Follows a room; the first visitor of a new room makes its key. */
  watchRoom(roomId, next, fail) {
    const roomRef = doc(db, 'chatRooms', roomId);
    let making = false;
    return onSnapshot(
      roomRef,
      (snapshot) => {
        if (snapshot.exists()) next({ id: roomId, ...snapshot.data() });
        else if (!making && !snapshot.metadata.fromCache) {
          making = true;
          runTransaction(db, async (transaction) => {
            if (!(await transaction.get(roomRef)).exists()) transaction.set(roomRef, { key: newKey(), closed: false, hidden: [], muted: [] });
          }).catch(fail);
        }
      },
      fail
    );
  },

  watchLast: (key, next) => onValue(ref(rtdb, `rooms/${key}/last`), (snapshot) => next(snapshot.val()), () => next(null)),

  watchMessages(key, next, fail, most = 150) {
    return onValue(
      query(ref(rtdb, `rooms/${key}/messages`), orderByChild('at'), limitToLast(most)),
      (snapshot) => {
        const list = [];
        snapshot.forEach((child) => {
          list.push({ id: child.key, ...child.val() });
        });
        next(list);
      },
      fail
    );
  },

  async send(key, uid, text, answer = null) {
    const clean = text.trim();
    if (!clean) return;
    if (clean.length > MAX_LIVE_LENGTH) throw new Error(`A message can have at most ${MAX_LIVE_LENGTH} characters.`);
    const id = push(ref(rtdb, `rooms/${key}/messages`)).key;
    await update(ref(rtdb, `rooms/${key}`), {
      [`messages/${id}`]: { by: uid, text: clean, at: serverTimestamp(), ...(answer ? { re: answer } : {}) },
      last: { at: serverTimestamp(), by: uid },
      [`typing/${uid}`]: null
    });
  },

  /** People take back their own messages; staff hide a message of somebody else. */
  takeBack: (key, messageId) => remove(ref(rtdb, `rooms/${key}/messages/${messageId}`)),
  hide: (roomId, messageId) => updateDoc(doc(db, 'chatRooms', roomId), { hidden: arrayUnion(messageId) }),
  mute: (roomId, uid, on) => updateDoc(doc(db, 'chatRooms', roomId), { muted: on ? arrayUnion(uid) : arrayRemove(uid) }),
  setClosed: (roomId, closed) => updateDoc(doc(db, 'chatRooms', roomId), { closed }),
  /** A new key: the old conversation is out of reach for everybody. */
  clear: (roomId) => updateDoc(doc(db, 'chatRooms', roomId), { key: newKey(), hidden: [] }),

  /** Shows me as present in the room until I leave it or the connection ends. */
  enter(key, uid) {
    const here = ref(rtdb, `rooms/${key}/online/${uid}`);
    const typing = ref(rtdb, `rooms/${key}/typing/${uid}`);
    const stop = onValue(ref(rtdb, '.info/connected'), (snapshot) => {
      if (snapshot.val() !== true) return;
      onDisconnect(typing).remove().catch(() => {});
      onDisconnect(here).remove().then(() => set(here, true)).catch((error) => console.warn('Room presence:', error.message));
    });
    return () => {
      stop();
      remove(here).catch(() => {});
      remove(typing).catch(() => {});
    };
  },

  watchOnline: (key, next) => onValue(ref(rtdb, `rooms/${key}/online`), (snapshot) => next(Object.keys(snapshot.val() || {})), () => next([])),
  watchTyping: (key, next) => onValue(ref(rtdb, `rooms/${key}/typing`), (snapshot) => next(Object.keys(snapshot.val() || {})), () => next([])),
  typing: (key, uid, on) => set(ref(rtdb, `rooms/${key}/typing/${uid}`), on ? true : null).catch(() => {}),

  /** Everybody who has a portal open now. */
  watchPeopleOnline: (next) =>
    onValue(query(ref(rtdb, 'presence/users'), orderByChild('state'), equalTo('online')), (snapshot) => next(Object.keys(snapshot.val() || {})), () => next([])),
  watchConnection: (next) => onValue(ref(rtdb, '.info/connected'), (snapshot) => next(snapshot.val() === true))
};
export default liveChat;
