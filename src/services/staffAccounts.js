/**
 * First accounts for the teachers.
 *
 * 1. The principal's office loads the list of teachers (staffRoster), switches on the shared first
 *    sign-in (username default_teacher, config/startLogin), and gives every teacher an own slip
 *    with a personal code (staffCodes/{code}).
 * 2. A teacher signs in with the shared account once and types the code. The code opens one card
 *    only, the own one: nobody sees or can choose the name of somebody else. After "Is this you?"
 *    the teacher makes an own username and password.
 * 3. staffClaims/{person} records who used the code; it works once. The new account gets exactly the
 *    role, subjects, department and headship that the office put in the code. The teacher cannot
 *    change them on the way (firestore.rules compares them), so nobody has to confirm anything.
 *
 * Accounts of before the codes wait with the role "pending" until the office confirms them.
 */
import { createUserWithEmailAndPassword, deleteUser, getAuth, sendEmailVerification, signInWithEmailAndPassword, signOut, updateProfile } from 'firebase/auth';
import { collection, deleteDoc, doc, getDoc, getDocs, getFirestore, onSnapshot, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { auth, db, createSecondaryApp, releaseSecondaryApp } from './firebase.js';
import { auditRecord, staffProfileRecord, validatePassword } from './authService.js';
import { asset } from '../utils/asset.js';
import { sameName } from './names.js';
import { ROLES, primaryRole, rolesOf, setsCalculation } from './roles.js';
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
const slug = (name) => String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/** The account somebody of the list already has: the same name in any order, or the same address. */
export function accountOf(person, users) {
  return (person.uid && users.find((user) => user.uid === person.uid)) || users.find((user) => !rolesOf(user).some((role) => [ROLES.LEARNER, ROLES.PENDING, ROLES.STARTER, ROLES.DISABLED].includes(role)) && (sameName(user.displayName, person.name) || (person.schoolEmail && user.email === person.schoolEmail)));
}

// Without letters and digits that look alike on paper: I, L, O, 0 and 1.
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 8;
export const cleanCode = (typed) => String(typed || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH);
/** ABCD-EFGH, as on the slip. */
export const showCode = (code) => [code.slice(0, 4), code.slice(4)].filter(Boolean).join('-');

function newCode() {
  const code = [];
  while (code.length < CODE_LENGTH) {
    // 248 is a multiple of 31: every letter is equally likely.
    crypto.getRandomValues(new Uint8Array(16)).forEach((byte) => byte < 248 && code.length < CODE_LENGTH && code.push(LETTERS[byte % 31]));
  }
  return code.join('');
}

/** The positions of somebody in the list. People from okatanass.com only have the departments they are head of. */
export const designationsOf = (person) => (person.designations?.length ? person.designations : (person.headOf || []).map((department) => ({ title: 'Head of Department', department })));

/** What the account and the public card of this person will be. */
export function contentOf(person) {
  const roles = [person.role || ROLES.TEACHER];
  const designations = designationsOf(person);
  const details = { roles, designations, displayName: person.name, subjects: person.subjects || [], department: person.department || '', schoolEmail: person.schoolEmail || '' };
  const { uid, updatedAt, ...card } = staffProfileRecord({ ...details, uid: '' });
  return {
    personId: person.id,
    name: person.name,
    classTeacher: person.classTeacher || '',
    account: { ...details, role: primaryRole(roles), headOf: person.headOf || [], ...(setsCalculation(designations) ? { calculates: true } : {}), ...(person.photo ? { photoURL: person.photo } : {}) },
    card: { ...card, qualifications: person.qualifications || '', bio: person.bio || '', photoURL: person.photo || '', ...(person.photo ? { photo: person.photo, photoId: person.photoId || '' } : {}), visible: true }
  };
}

export const staffAccounts = {
  subscribeRoster: (callback, onError) => listen('staffRoster', (list) => callback(list.sort((a, b) => a.name.localeCompare(b.name))), onError),
  /** Positions that wait for a new person. */
  subscribePosts: (callback, onError) => listen('staffPosts', callback, onError),
  subscribeClaims: (callback, onError) => listen('staffClaims', (list) => callback(list.sort((a, b) => a.name.localeCompare(b.name))), onError),
  subscribeStartLogin: (callback) => onSnapshot(doc(db, 'config', 'startLogin'), (snapshot) => callback(snapshot.exists() ? snapshot.data() : null), () => callback(null)),

  // ----- The list of teachers -----

  /** Adds the teachers of okatanass.com that are not in the list yet. Returns how many were added. */
  async loadRoster(known, users) {
    const response = await fetch(asset('data/staff.json'));
    if (!response.ok) throw new Error('The list of teachers could not be loaded. Try again.');
    // Somebody who left the school does not come back with this button.
    const gone = (await getDocs(collection(db, 'staffChanges'))).docs.map((item) => item.data()).filter((change) => change.state === 'published' && change.old?.rosterId).map((change) => change.old.rosterId);
    const missing = (await response.json()).people.filter((person) => !known.some((item) => item.id === person.id) && !gone.includes(person.id));
    const batch = writeBatch(db);
    missing.forEach(({ id, ...person }) => batch.set(doc(db, 'staffRoster', id), { ...person, uid: accountOf(person, users)?.uid || '' }));
    if (missing.length) await batch.commit();
    return missing.length;
  },

  /** The account somebody made or already had. */
  linkAccount: (id, uid) => updateDoc(doc(db, 'staffRoster', id), { uid }),

  // ----- Personal codes -----

  subscribeCodes: (callback, onError) => listen('staffCodes', callback, onError),

  /** Makes a code for each of these people. `old` is a code that stops working. Returns { personId: code }. */
  async makeCodes(people, old = '') {
    const made = {};
    const batch = writeBatch(db);
    if (old) batch.delete(doc(db, 'staffCodes', old));
    people.forEach((person) => {
      made[person.id] = newCode();
      batch.set(doc(db, 'staffCodes', made[person.id]), contentOf(person));
    });
    await batch.commit();
    return made;
  },

  /** For the teacher, signed in with the shared account: whose code is this? */
  async openCode(typed) {
    const code = cleanCode(typed);
    const found = code.length === CODE_LENGTH ? await getDoc(doc(db, 'staffCodes', code)) : null;
    if (!found?.exists()) throw new Error('This code is not known. Compare it with the newest email from the principal’s office, letter by letter.');
    const { personId, name, account, classTeacher } = found.data();
    if ((await getDoc(doc(db, 'staffClaims', personId))).exists()) {
      throw new Error('This code was used already, so there is an account for it. Sign in with that username, or use “Forgot password”. If it was not you, tell the principal’s office now.');
    }
    return { code, id: personId, name, classTeacher: classTeacher || '', subjects: account.subjects, department: account.department, designations: account.designations, photo: account.photoURL || '' };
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

  async isFree(username) {
    return !(await getDoc(doc(db, 'usernames', cleanUsername(username)))).exists();
  },

  /** `person` comes from openCode. Runs while the shared account is signed in, and ends signed in with the new account. */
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
        // The shared account hands in the code for the new account …
        await setDoc(claimRef, { uid: user.uid, username, name: person.name, at: Date.now(), recovery: Boolean(google.trim()), code: person.code });
        try {
          // … and the new account writes its own records, exactly as the code says.
          const own = getFirestore(app);
          const { account, card } = (await getDoc(doc(db, 'staffCodes', person.code))).data();
          const batch = writeBatch(own);
          batch.set(doc(own, 'users', user.uid), { ...account, uid: user.uid, email, username, rosterId: person.id, createdAt: serverTimestamp() });
          batch.set(doc(own, 'staffProfiles', user.uid), { ...card, uid: user.uid, updatedAt: serverTimestamp() });
          batch.set(doc(own, 'usernames', username), { uid: user.uid, email });
          await batch.commit();
        } catch (error) {
          await deleteDoc(claimRef).catch(() => {});
          throw error;
        }
      } catch (error) {
        await deleteUser(user).catch(() => {});
        if (error.code === 'permission-denied') throw new Error('This code was just used, or the shared sign-in was switched off. Speak to the principal’s office.');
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

  // ----- The principal's office -----

  /** Runs when the office opens the portal: links a new account to the list and to the class it looks after. */
  async settle(claim, classes) {
    const person = (await getDoc(doc(db, 'staffRoster', claim.id))).data();
    const batch = writeBatch(db);
    if (person) batch.update(doc(db, 'staffRoster', claim.id), { uid: claim.uid });
    const group = person?.classTeacher && classes.find((item) => item.name.toUpperCase() === person.classTeacher.toUpperCase() && !item.classTeacherUid);
    if (group) batch.update(doc(db, 'classes', group.id), { classTeacherUid: claim.uid, classTeacherName: person.name });
    batch.update(doc(db, 'staffClaims', claim.id), { settled: true });
    await batch.commit();
  },

  async confirm(claim, person, classes, actor) {
    const own = await getDoc(doc(db, 'users', claim.uid));
    if (!own.exists()) throw new Error(`${claim.name} did not finish. Press “Start again” for this name.`);
    const roles = [person.role || ROLES.TEACHER];
    const designations = designationsOf(person);
    const details = { roles, displayName: person.name, designations, subjects: person.subjects || [], department: person.department || '' };
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', claim.uid), { ...details, role: primaryRole(roles), headOf: person.headOf || [], calculates: setsCalculation(designations), schoolEmail: person.schoolEmail || '', createdByUid: actor.uid, updatedAt: serverTimestamp() });
    batch.set(doc(db, 'staffProfiles', claim.uid), { ...staffProfileRecord({ ...details, uid: claim.uid, schoolEmail: person.schoolEmail || '' }), qualifications: '', bio: '', photoURL: '', visible: true });
    batch.update(doc(db, 'staffRoster', person.id), { uid: claim.uid });
    batch.delete(doc(db, 'staffClaims', person.id));
    const group = person.classTeacher && classes.find((item) => item.name.toUpperCase() === person.classTeacher.toUpperCase() && !item.classTeacherUid);
    if (group) batch.update(doc(db, 'classes', group.id), { classTeacherUid: claim.uid, classTeacherName: person.name });
    batch.set(doc(collection(db, 'auditLogs')), auditRecord(actor, 'account.confirmed', `${person.name} (${claim.username}) confirmed as ${roles[0]}${group ? `, class teacher of ${group.name}` : ''}`, { targetUid: claim.uid, roles }));
    await batch.commit();
  },

  /** Closes the account, and its code. The teacher gets a new code: it was somebody else, or cannot sign in any more. */
  async startAgain({ rosterId, uid, name, code = '' }, actor) {
    const own = uid ? await getDoc(doc(db, 'users', uid)) : null;
    const batch = writeBatch(db);
    batch.delete(doc(db, 'staffClaims', rosterId));
    batch.update(doc(db, 'staffRoster', rosterId), { uid: '' });
    if (code) batch.delete(doc(db, 'staffCodes', code));
    if (own?.exists()) {
      batch.update(doc(db, 'users', uid), { role: ROLES.DISABLED, roles: [ROLES.DISABLED], rolesBeforeDisable: [] });
      batch.delete(doc(db, 'staffProfiles', uid)); // the staff page shows the name from the list again
      if (own.data().username) batch.delete(doc(db, 'usernames', own.data().username));
    }
    batch.set(doc(collection(db, 'auditLogs')), auditRecord(actor, 'account.start_again', `${name} starts again with the first sign-in`, { targetUid: uid || '' }));
    await batch.commit();
  }
};
