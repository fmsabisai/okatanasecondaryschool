/**
 * First accounts for the teachers.
 *
 * 1. The principal's office loads the list of teachers (staffRoster) and switches on the shared
 *    first sign-in: username default_teacher with a password of their choice (config/startLogin).
 * 2. A teacher signs in with it once, chooses the own name from the list, and makes an own
 *    username and password. That creates an account without any rights (role "pending").
 *    staffClaims/{person} keeps the name taken.
 * 3. The principal's office confirms that it really is that teacher. Only then does the account
 *    get its role, subjects, department and headship. Without this step everybody who hears the
 *    shared password, a learner too, could open the marks of the school.
 */
import { createUserWithEmailAndPassword, deleteUser, getAuth, sendEmailVerification, signInWithEmailAndPassword, signOut, updateProfile } from 'firebase/auth';
import { collection, deleteDoc, doc, getDoc, getFirestore, onSnapshot, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import { auth, db, createSecondaryApp, releaseSecondaryApp } from './firebase.js';
import { auditRecord, staffProfileRecord, validatePassword } from './authService.js';
import { asset } from '../utils/asset.js';
import { ROLES, primaryRole, rolesOf } from './roles.js';
import { START_NAME, cleanUsername, emailProblem, inventedAddress, isSharedPassword, usernameProblem } from './usernames.js';

const listen = (name, callback, onError) =>
  onSnapshot(
    collection(db, name),
    (snapshot) => callback(snapshot.docs.map((item) => ({ ...item.data(), id: item.id }))),
    (error) => {
      console.error(`Could not load ${name}:`, error);
      if (onError) onError(error);
    }
  );
const words = (name) => String(name || '').toLowerCase().replace(/^(mr|ms|mrs|miss|dr|tate|meme)\.?\s+/, '').split(/[^a-z]+/).filter(Boolean).sort().join(' ');
const slug = (name) => String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/** The account somebody of the list already has: the same name in any order, or the same address. */
export function accountOf(person, users) {
  return (person.uid && users.find((user) => user.uid === person.uid)) || users.find((user) => !rolesOf(user).some((role) => [ROLES.LEARNER, ROLES.PENDING, ROLES.STARTER, ROLES.DISABLED].includes(role)) && (words(user.displayName) === words(person.name) || (person.schoolEmail && user.email === person.schoolEmail)));
}

export const staffAccounts = {
  subscribeRoster: (callback, onError) => listen('staffRoster', (list) => callback(list.sort((a, b) => a.name.localeCompare(b.name))), onError),
  subscribeClaims: (callback, onError) => listen('staffClaims', (list) => callback(list.sort((a, b) => a.name.localeCompare(b.name))), onError),
  subscribeStartLogin: (callback) => onSnapshot(doc(db, 'config', 'startLogin'), (snapshot) => callback(snapshot.exists() ? snapshot.data() : null), () => callback(null)),

  // ----- The list of teachers -----

  /** Adds the teachers of okatanass.com that are not in the list yet. Returns how many were added. */
  async loadRoster(known, users) {
    const response = await fetch(asset('data/staff.json'));
    if (!response.ok) throw new Error('The list of teachers could not be loaded. Try again.');
    const missing = (await response.json()).people.filter((person) => !known.some((item) => item.id === person.id));
    const batch = writeBatch(db);
    missing.forEach(({ id, ...person }) => batch.set(doc(db, 'staffRoster', id), { ...person, uid: accountOf(person, users)?.uid || '' }));
    if (missing.length) await batch.commit();
    return missing.length;
  },

  async savePerson({ id, ...person }) {
    await setDoc(doc(db, 'staffRoster', id || slug(person.name)), { role: ROLES.TEACHER, subjects: [], department: '', headOf: [], classTeacher: '', schoolEmail: '', uid: '', ...person });
  },

  async removePerson(id) {
    await deleteDoc(doc(db, 'staffRoster', id));
  },

  // ----- The shared first sign-in -----

  /** Makes the shared sign-in, or a new one with another password (the old one stops working). */
  async createStartLogin(password, before, actor) {
    const problem = validatePassword(password);
    if (problem) throw new Error(problem);
    const email = inventedAddress(`${START_NAME}.${Date.now().toString(36)}`);
    const app = createSecondaryApp();
    try {
      const { user } = await createUserWithEmailAndPassword(getAuth(app), email, password);
      const batch = writeBatch(db);
      batch.set(doc(db, 'users', user.uid), { uid: user.uid, email, username: START_NAME, displayName: 'First sign-in of teachers', role: ROLES.STARTER, roles: [ROLES.STARTER], createdAt: serverTimestamp(), createdByUid: actor.uid });
      batch.set(doc(db, 'usernames', START_NAME), { uid: user.uid, email });
      if (before?.uid) batch.update(doc(db, 'users', before.uid), { role: ROLES.DISABLED, roles: [ROLES.DISABLED], rolesBeforeDisable: [] });
      batch.set(doc(db, 'config', 'startLogin'), { uid: user.uid, on: true, changedAt: Date.now() });
      batch.set(doc(collection(db, 'auditLogs')), auditRecord(actor, 'account.start_login', `The first sign-in ${START_NAME} was ${before ? 'renewed' : 'switched on'}`, {}));
      try {
        await batch.commit();
      } catch (error) {
        await deleteUser(user).catch(() => {});
        throw error;
      }
    } finally {
      await releaseSecondaryApp(app);
    }
  },

  async switchStartLogin(start, on, actor) {
    const role = on ? ROLES.STARTER : ROLES.DISABLED;
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', start.uid), { role, roles: [role] });
    batch.set(doc(db, 'config', 'startLogin'), { uid: start.uid, on, changedAt: Date.now() });
    batch.set(doc(collection(db, 'auditLogs')), auditRecord(actor, 'account.start_login', `The first sign-in ${START_NAME} was switched ${on ? 'on' : 'off'}`, {}));
    await batch.commit();
  },

  // ----- A teacher makes an own account -----

  /** Runs while the shared account is signed in, and ends signed in with the new account. */
  async claim({ person, username: typed, password, email: google = '' }) {
    const username = cleanUsername(typed);
    const problem = usernameProblem(username) || validatePassword(password) || (google.trim() ? emailProblem(google) : null);
    if (problem) throw new Error(problem);
    if (isSharedPassword(password)) throw new Error('This is the password that everybody knows. Choose one that only you know.');
    if ((await getDoc(doc(db, 'usernames', username))).exists()) throw new Error('That username is taken. Choose another one.');
    const email = google.trim().toLowerCase() || inventedAddress(username);

    const app = createSecondaryApp();
    try {
      let user;
      try {
        ({ user } = await createUserWithEmailAndPassword(getAuth(app), email, password));
      } catch (error) {
        if (error.code === 'auth/email-already-in-use') throw new Error(google.trim() ? 'This Google email already belongs to an account of the school. Sign in with that account, or use another address.' : 'That username is taken. Choose another one.');
        throw error;
      }
      const claimRef = doc(db, 'staffClaims', person.id);
      try {
        // The shared account takes the name, which also proves that this person knew its password …
        await setDoc(claimRef, { uid: user.uid, username, name: person.name, at: Date.now(), recovery: Boolean(google.trim()) });
        try {
          // … and the new account writes its own record.
          const own = getFirestore(app);
          const batch = writeBatch(own);
          batch.set(doc(own, 'users', user.uid), { uid: user.uid, email, username, displayName: person.name, role: ROLES.PENDING, roles: [ROLES.PENDING], rosterId: person.id, schoolEmail: person.schoolEmail || '', createdAt: serverTimestamp() });
          batch.set(doc(own, 'usernames', username), { uid: user.uid, email });
          await batch.commit();
        } catch (error) {
          await deleteDoc(claimRef).catch(() => {});
          throw error;
        }
      } catch (error) {
        await deleteUser(user).catch(() => {});
        if (error.code === 'permission-denied') throw new Error('This name was just taken, or the first sign-in was switched off. Speak to the principal’s office.');
        throw error;
      }
      await updateProfile(user, { displayName: person.name }).catch(() => {});
      if (google.trim()) await sendEmailVerification(user).catch((error) => console.warn('Verification email not sent:', error.message));
      await signOut(getAuth(app)).catch(() => {});
    } finally {
      await releaseSecondaryApp(app);
    }
    await signInWithEmailAndPassword(auth, email, password);
  },

  // ----- The principal's office decides -----

  async confirm(claim, person, classes, actor) {
    const own = await getDoc(doc(db, 'users', claim.uid));
    if (!own.exists()) throw new Error(`${claim.name} did not finish. Press “Start again” for this name.`);
    const roles = [person.role || ROLES.TEACHER];
    const designations = (person.headOf || []).map((department) => ({ title: 'Head of Department', department }));
    const details = { roles, displayName: person.name, designations, subjects: person.subjects || [], department: person.department || '' };
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', claim.uid), { ...details, role: primaryRole(roles), headOf: person.headOf || [], schoolEmail: person.schoolEmail || '', createdByUid: actor.uid, updatedAt: serverTimestamp() });
    batch.set(doc(db, 'staffProfiles', claim.uid), { ...staffProfileRecord({ ...details, uid: claim.uid, schoolEmail: person.schoolEmail || '' }), qualifications: '', bio: '', photoURL: '', visible: true });
    batch.update(doc(db, 'staffRoster', person.id), { uid: claim.uid });
    batch.delete(doc(db, 'staffClaims', person.id));
    const group = person.classTeacher && classes.find((item) => item.name.toUpperCase() === person.classTeacher.toUpperCase() && !item.classTeacherUid);
    if (group) batch.update(doc(db, 'classes', group.id), { classTeacherUid: claim.uid, classTeacherName: person.name });
    batch.set(doc(collection(db, 'auditLogs')), auditRecord(actor, 'account.confirmed', `${person.name} (${claim.username}) confirmed as ${roles[0]}${group ? `, class teacher of ${group.name}` : ''}`, { targetUid: claim.uid, roles }));
    await batch.commit();
  },

  /** Frees the name in the list again: it was somebody else, or the teacher cannot sign in any more. */
  async startAgain({ rosterId, uid, name }, actor) {
    const own = uid ? await getDoc(doc(db, 'users', uid)) : null;
    const batch = writeBatch(db);
    batch.delete(doc(db, 'staffClaims', rosterId));
    batch.update(doc(db, 'staffRoster', rosterId), { uid: '' });
    if (own?.exists()) {
      batch.update(doc(db, 'users', uid), { role: ROLES.DISABLED, roles: [ROLES.DISABLED], rolesBeforeDisable: [] });
      if (own.data().username) batch.delete(doc(db, 'usernames', own.data().username));
    }
    batch.set(doc(collection(db, 'auditLogs')), auditRecord(actor, 'account.start_again', `${name} starts again with the first sign-in`, { targetUid: uid || '' }));
    await batch.commit();
  }
};
