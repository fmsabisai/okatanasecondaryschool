/**
 * Demo mode: practice users and dummy data, switched on and off by the principal.
 *
 * The demo is a second Firebase project with the same website in front of it. While it is on, the
 * sign-in page offers it; a browser that enters it works only with that project until it leaves.
 * So nothing of the demo is ever part of the real system, and when the principal switches it off,
 * every browser that is still in the demo leaves it.
 *
 *   config/demo          { on, changedAt, changedByName }   everybody may read it (real project)
 *   config/demoAccounts  { list: [{ username, password, name, role, detail }], code }   management only
 */
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { Timestamp, collection, collectionGroup, doc, getDocs, getFirestore, onSnapshot, serverTimestamp, writeBatch } from 'firebase/firestore';
import { getDatabase, ref, set } from 'firebase/database';
import { auditRecord } from './authService.js';
import { app, db, auth, demoConfig, firebaseConfig, isDemo, setDemoFlag } from './firebase.js';
import { BELOW, TOP, prepareDemo } from './demoData.js';
import { asset } from '../utils/asset.js';

export { isDemo };
let real = null;
/** The real project, also while this browser is in the demo. */
const realDb = () => {
  if (!isDemo) return db;
  real ||= getFirestore(initializeApp(firebaseConfig, 'real'));
  return real;
};

const stamp = (value) => {
  if (Array.isArray(value)) return value.map(stamp);
  if (value && typeof value === 'object') return '__t' in value ? Timestamp.fromMillis(value.__t) : Object.fromEntries(Object.entries(value).map(([key, item]) => [key, stamp(item)]));
  return value;
};

export const demo = {
  /** Calls back with { on, changedAt, changedByName }. */
  subscribe(callback) {
    return onSnapshot(
      doc(realDb(), 'config', 'demo'),
      (snapshot) => callback({ on: false, ...(snapshot.data() || {}) }),
      () => callback({ on: false, unknown: true })
    );
  },

  subscribeAccounts(callback) {
    return onSnapshot(doc(db, 'config', 'demoAccounts'), (snapshot) => callback(snapshot.data() || null), () => callback(null));
  },

  async switch(on, actor) {
    const batch = writeBatch(db);
    batch.set(doc(db, 'config', 'demo'), { on, changedAt: Date.now(), changedByName: actor.displayName || '' });
    batch.set(doc(collection(db, 'auditLogs')), auditRecord(actor, 'demo.switched', `Demo mode was switched ${on ? 'on' : 'off'}`, {}));
    await batch.commit();
  },

  /** This browser goes into the demo, to its sign-in page. */
  enter(username = '') {
    setDemoFlag(true);
    try { sessionStorage.setItem('demo-username', username); } catch { /* not remembered */ }
    window.location.assign(asset('portal/login'));
  },

  async leave(to = '') {
    await signOut(auth).catch(() => {});
    setDemoFlag(false);
    window.location.assign(asset(to));
  },

  /** What was typed on the real sign-in page before this browser came here. */
  takeUsername() {
    try {
      const name = sessionStorage.getItem('demo-username') || '';
      sessionStorage.removeItem('demo-username');
      return name;
    } catch {
      return '';
    }
  },

  /** Puts the demo school back as it was. Runs in the browser of the principal, signed in as the demo principal. */
  async reset(accounts, onProgress = () => {}) {
    const boss = accounts.list.find((item) => item.role === 'principal');
    const source = prepareDemo(await (await fetch(asset('data/demo-school.json'))).json());
    const other = initializeApp(demoConfig, `demo-reset-${Date.now()}`);
    try {
      const there = getFirestore(other);
      await signInWithEmailAndPassword(getAuth(other), source.accounts.find((item) => item.username === boss.username).email, boss.password);
      onProgress(4);
      const found = (await Promise.all([...TOP.map((name) => getDocs(collection(there, name))), ...BELOW.map((name) => getDocs(collectionGroup(there, name)))])).flatMap((list) => list.docs.map((item) => item.ref.path));
      const old = found.filter((path) => !(path in source.docs));
      // The account that does the work goes last, and only as a whole.
      const work = [...old.map((path) => [path, null]), ...Object.entries(source.docs)];
      for (let index = 0; index < work.length; index += 300) {
        const batch = writeBatch(there);
        work.slice(index, index + 300).forEach(([path, data]) => (data ? batch.set(doc(there, path), stamp(data)) : batch.delete(doc(there, path))));
        await batch.commit();
        onProgress(10 + Math.round((Math.min(index + 300, work.length) / work.length) * 80));
      }
      const live = getDatabase(other);
      await Promise.all(['rooms', 'chats', 'userThreads'].map((name) => set(ref(live, name), source.rtdb[name] || null)));
      await signOut(getAuth(other));
      onProgress(100);
      return { removed: old.length, written: Object.keys(source.docs).length };
    } finally {
      await deleteApp(other);
    }
  }
};
export { app, serverTimestamp };
