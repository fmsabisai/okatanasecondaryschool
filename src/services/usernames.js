/**
 * Usernames and recovery addresses.
 *
 * Firebase signs people in with an email address. A username is a short name for that address:
 *   usernames/{username}  { uid, email, pending? }
 * The sign-in page reads one name at a time; nobody can list them (firestore.rules).
 *
 * The address of the account is the Google email the person added, so the link of "Forgot password"
 * goes there. Somebody who added none has an invented address that cannot receive anything.
 * `pending` is a new address that was typed in but not yet confirmed through the link in the mail.
 */
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword, verifyBeforeUpdateEmail } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, updateDoc, writeBatch } from 'firebase/firestore';
import { auth, db, isDemo } from './firebase.js';

const INVENTED = '@okatanasecondaryschool.web.app';
export const START_NAME = 'default_teacher';
/** The first password of the shared sign-in, as the guide, the slips and the email say it. Everybody may know it: only the personal code opens an account. */
export const START_PASSWORD = 'Default123!!';

export const cleanUsername = (value) => String(value || '').trim().toLowerCase();
export const inventedAddress = (username) => `${username}${INVENTED}`;
export const usesInventedAddress = (email) => String(email || '').endsWith(INVENTED);

/** na•••••@gmail.com */
export function hideAddress(email) {
  const [name, domain] = String(email).split('@');
  return `${name.slice(0, 2)}•••@${domain}`;
}

export function usernameProblem(value) {
  const name = cleanUsername(value);
  if (!/^[a-z][a-z0-9._-]{2,29}$/.test(name)) return 'A username has 3 to 30 letters, digits, dots, dashes or underscores, and starts with a letter.';
  if (name.startsWith('default')) return 'Choose a username of your own.';
  return null;
}

export function emailProblem(value) {
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(value || '').trim()) && !usesInventedAddress(value) ? null : 'That email address is not valid.';
}

/** The addresses to try for what was typed on the sign-in page: an email address or a username. */
export async function addressesFor(typed) {
  const name = cleanUsername(typed);
  if (name.includes('@')) return [name];
  const found = /^[a-z][a-z0-9._-]{2,29}$/.test(name) ? await getDoc(doc(db, 'usernames', name)) : null;
  // The same answer as for a wrong password.
  if (!found || !found.exists()) throw Object.assign(new Error('Unknown username'), { code: 'auth/invalid-credential' });
  return [found.data().email, found.data().pending].filter(Boolean);
}

/** After a new recovery address was confirmed, the account has another address than our records. */
export async function syncSignIn(user) {
  try {
    const own = await getDoc(doc(db, 'users', user.uid));
    if (!own.exists() || !user.email || own.data().email === user.email) return;
    const { username, email, schoolEmail } = own.data();
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', user.uid), { email: user.email, ...(schoolEmail === undefined && email ? { schoolEmail: email } : {}), updatedAt: serverTimestamp() });
    if (username) batch.set(doc(db, 'usernames', username), { uid: user.uid, email: user.email });
    await batch.commit();
  } catch (error) {
    console.warn('The new address could not be recorded:', error.message);
  }
}

// What was typed for the shared first sign-in, kept in memory only, so that it is not chosen again.
let shared = '';
export const rememberShared = (name, password) => {
  shared = cleanUsername(name) === START_NAME ? password : '';
};
export const isSharedPassword = (password) => Boolean(shared) && password === shared;

async function confirmItIsMe(password) {
  if (isDemo) throw new Error('In the demo the passwords stay as they are, so that the next person can sign in too.');
  const user = auth.currentUser;
  if (!user) throw new Error('You are not signed in.');
  try {
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, password));
  } catch (error) {
    if (['auth/invalid-credential', 'auth/wrong-password'].includes(error.code)) throw new Error('Your current password is not correct.');
    throw error;
  }
  return user;
}

export const accountSecurity = {
  async setUsername(value, profile) {
    if (isDemo) throw new Error('In the demo the usernames stay as they are, so that the next person can sign in too.');
    const problem = usernameProblem(value);
    if (problem) throw new Error(problem);
    const username = cleanUsername(value);
    if (username === profile.username) return;
    if ((await getDoc(doc(db, 'usernames', username))).exists()) throw new Error('That username is taken. Choose another one.');
    const user = auth.currentUser;
    const batch = writeBatch(db);
    batch.set(doc(db, 'usernames', username), { uid: user.uid, email: user.email });
    batch.update(doc(db, 'users', user.uid), { username, email: user.email, updatedAt: serverTimestamp() });
    if (profile.username) batch.delete(doc(db, 'usernames', profile.username));
    await batch.commit();
  },

  /** Sends a link to the new address. The address counts from the moment that link is opened. */
  async setRecoveryEmail(value, password, profile) {
    const problem = emailProblem(value);
    if (problem) throw new Error(problem);
    const email = String(value).trim().toLowerCase();
    const user = await confirmItIsMe(password);
    await verifyBeforeUpdateEmail(user, email);
    if (profile.username) await updateDoc(doc(db, 'usernames', profile.username), { pending: email });
  },

  async setPassword(current, next) {
    await updatePassword(await confirmItIsMe(current), next);
  }
};
