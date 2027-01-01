/**
 * The line between the portal and Teacher Hub (public/hub, shown in a frame).
 *
 * Teacher Hub is a program of its own, built from the same source as
 * teachers-hub-na.web.app. Inside the portal it has no sign-in and no database of its own:
 * it reads and writes through this object, so it always works with the account that is signed
 * in to the portal and under the same firestore.rules. Everything crosses the line as JSON
 * text, because objects of one window are foreign objects to the other.
 */
import { collection, deleteField, doc, getDoc, onSnapshot, query, serverTimestamp, where, writeBatch } from 'firebase/firestore';
import { db } from './firebase.js';

const plain = (value) => JSON.stringify(value, (key, item) => (item && typeof item === 'object' && typeof item.seconds === 'number' && typeof item.nanoseconds === 'number' ? item.seconds * 1000 : item));
const revive = (value) => {
  if (value === '__delete__') return deleteField();
  if (value === '__now__') return serverTimestamp();
  if (Array.isArray(value)) return value.map(revive);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, revive(item)]));
  return value;
};
const at = (path) => doc(db, ...path.split('/'));
const record = (snapshot) => ({ ...snapshot.data(), id: snapshot.id });

/** person: { uid, name, email, roles, subjects, department, headOf, calculates } */
export function createHubBridge(person) {
  const open = new Set();
  return {
    me: () => JSON.stringify(person),
    async get(path) {
      const snapshot = await getDoc(at(path));
      return snapshot.exists() ? plain(record(snapshot)) : null;
    },
    /** spec: { doc } or { col, where: [[field, operator, value], …] } */
    watch(spec, next, fail) {
      const wanted = JSON.parse(spec);
      const source = wanted.doc ? at(wanted.doc) : query(collection(db, ...wanted.col.split('/')), ...(wanted.where || []).map((rule) => where(...rule)));
      const stop = onSnapshot(
        source,
        (snapshot) => next(wanted.doc ? (snapshot.exists() ? plain(record(snapshot)) : 'null') : plain(snapshot.docs.map(record))),
        (error) => fail(error.code || '', error.message)
      );
      open.add(stop);
      return () => {
        stop();
        open.delete(stop);
      };
    },
    async write(text) {
      const batch = writeBatch(db);
      for (const { op, path, data } of JSON.parse(text)) {
        if (op === 'delete') batch.delete(at(path));
        else if (op === 'update') batch.update(at(path), revive(data));
        else batch.set(at(path), revive(data), op === 'merge' ? { merge: true } : {});
      }
      await batch.commit();
    },
    close() {
      open.forEach((stop) => stop());
      open.clear();
    }
  };
}
