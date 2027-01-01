/**
 * Authentication and account repository.
 *
 * Exposes one `authRepository` object with the same interface for the Firebase
 * backend (this file) and the Hostinger REST backend (rest/restAuthRepository.js).
 *
 * A "session" passed to subscribeSession() callbacks always has this shape:
 *   {
 *     status: 'loading' | 'signedOut' | 'signedIn',
 *     user:    { uid, email, emailVerified, displayName } | null,
 *     profile: { uid, email, displayName, role, roles, designations, phone, ... } | null,
 *     claimsRole: string    // role present in the Auth token custom claims ('' if none yet)
 *   }
 */

import {
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  sendPasswordResetEmail,
  sendEmailVerification,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  updateProfile,
  getAuth,
  signOut as signOutInstance
} from 'firebase/auth';
import {
  doc,
  getDoc,
  onSnapshot,
  writeBatch,
  serverTimestamp,
  collection,
  query,
  orderBy,
  updateDoc,
  arrayUnion,
  arrayRemove,
  deleteField
} from 'firebase/firestore';
import { auth, db, DATA_BACKEND, createSecondaryApp, releaseSecondaryApp } from './firebase.js';
import { createRestAuthRepository } from './rest/restAuthRepository.js';
import { subjectGroupId } from './lmsService.js';
import { addressesFor, syncSignIn, usesInventedAddress, hideAddress, rememberShared } from './usernames.js';

import {
  ROLES,
  ROLE_LABELS,
  ROLE_HOME,
  rolesOf,
  primaryRole,
  validateRoles,
  rolesLabel,
  staffTypeFor,
  designationLabel,
  mayTeach,
  headOf,
  setsCalculation
} from './roles.js';

export { ROLES, ROLE_LABELS, ROLE_HOME } from './roles.js';

const STAFF_ROLES = [ROLES.PRINCIPAL, ROLES.ADMIN, ROLES.TEACHER, ROLES.HOSTEL];

function isStaffRoleSet(roles) {
  return roles.some((role) => STAFF_ROLES.includes(role));
}

/** Public staff-directory card derived from an account. */
export function staffProfileRecord({ uid, displayName, email, schoolEmail, roles, designations = [], subjects = [], position, department }) {
  const titles = designations.map(designationLabel);
  const mainTitle =
    position ||
    (roles.includes(ROLES.PRINCIPAL) ? 'Principal' : titles[0] || (roles.includes(ROLES.TEACHER) ? 'Teacher' : roles.includes(ROLES.HOSTEL) ? 'Hostel staff' : 'Staff'));
  return {
    uid,
    displayName,
    // The public card shows the address of the school. An own Google address for the recovery of the
    // password is nobody else's business, so it never comes here.
    email: schoolEmail === undefined ? email : schoolEmail,
    position: mainTitle,
    department: department || (designations.find((designation) => designation.department) || {}).department || '',
    designations,
    staffType: staffTypeFor(roles, designations),
    subjects: mayTeach(roles) ? subjects : [],
    sortOrder: roles.includes(ROLES.PRINCIPAL) ? 0 : designations.some((designation) => designation.title === 'Deputy Principal') ? 10 : designations.some((designation) => designation.title === 'Head of Department') ? 50 : 500,
    updatedAt: serverTimestamp()
  };
}

const FRIENDLY_ERRORS = {
  'auth/invalid-credential': 'The username, email address or password is incorrect.',
  'auth/wrong-password': 'The username, email address or password is incorrect.',
  'auth/user-not-found': 'No account exists for that email address. Accounts are created by the school office.',
  'auth/invalid-email': 'That email address is not valid.',
  'auth/user-disabled': 'This account has been disabled. Please contact the school office.',
  'auth/too-many-requests': 'Too many attempts. Please wait a few minutes and try again.',
  'auth/network-request-failed': 'No internet connection. Check your connection and try again.',
  'auth/email-already-in-use': 'An account with this email address already exists.',
  'auth/weak-password': 'The password must be at least 8 characters long.',
  'auth/missing-password': 'Please enter a password.',
  'permission-denied': 'You do not have permission to do that.',
  'auth/requires-recent-login': 'Please sign out and sign in again before doing that.'
};

export function friendlyAuthError(error) {
  if (!error) return 'Something went wrong.';
  return FRIENDLY_ERRORS[error.code] || error.message || 'Something went wrong.';
}

export function validatePassword(password) {
  if (!password || password.length < 8) return 'The password must be at least 8 characters long.';
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) return 'The password must contain letters and numbers.';
  return null;
}

function normalizeTimestamps(data) {
  const result = {};
  Object.entries(data || {}).forEach(([key, value]) => {
    result[key] = value && typeof value.toMillis === 'function' ? value.toMillis() : value;
  });
  return result;
}

export function auditRecord(actor, type, summary, details) {
  return {
    type,
    summary,
    details,
    actorUid: actor.uid,
    actorName: actor.displayName || actor.email || 'Unknown user',
    actorRole: actor.role || '',
    actorRoles: actor.roles || (actor.role ? [actor.role] : []),
    createdAt: serverTimestamp()
  };
}

function plainUser(firebaseUser) {
  return {
    uid: firebaseUser.uid,
    email: firebaseUser.email,
    emailVerified: firebaseUser.emailVerified,
    displayName: firebaseUser.displayName || ''
  };
}

export function createFirebaseAuthRepository() {
  return {
    backend: 'firebase',

    subscribeSession(callback) {
      let profileUnsubscribe = null;
      let lastRefreshedRole = null;
      callback({ status: 'loading', user: null, profile: null, claimsRole: '' });

      const authUnsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
        if (profileUnsubscribe) {
          profileUnsubscribe();
          profileUnsubscribe = null;
        }
        if (!firebaseUser) {
          lastRefreshedRole = null;
          callback({ status: 'signedOut', user: null, profile: null, claimsRole: '' });
          return;
        }

        let tokenResult = await firebaseUser.getIdTokenResult();
        let refused = 0;
        const watchProfile = () => onSnapshot(
          doc(db, 'users', firebaseUser.uid),
          async (snapshot) => {
            refused = 0;
            const profile = snapshot.exists() ? { uid: snapshot.id, ...normalizeTimestamps(snapshot.data()) } : null;
            // When the Cloud Function has mirrored a new role into custom claims, refresh
            // the ID token so the claim is available to Realtime Database and Storage.
            if (profile && profile.claimsSyncedRole && profile.claimsSyncedRole !== tokenResult.claims.role && lastRefreshedRole !== profile.claimsSyncedRole) {
              lastRefreshedRole = profile.claimsSyncedRole;
              try {
                tokenResult = await firebaseUser.getIdTokenResult(true);
              } catch (error) {
                console.warn('Could not refresh the ID token:', error.message);
              }
            }
            callback({
              status: 'signedIn',
              user: plainUser(auth.currentUser || firebaseUser),
              profile,
              claimsRole: tokenResult.claims.role || ''
            });
          },
          (error) => {
            // Right after the sign-in, or while a new version is published, the database can refuse
            // for a moment. The listener is over then, so ask again before saying that it failed.
            if (refused < 3) {
              refused += 1;
              const timer = setTimeout(async () => {
                await firebaseUser.getIdToken(true).catch(() => {});
                if (profileUnsubscribe === stop) profileUnsubscribe = watchProfile();
              }, 700 * refused);
              const stop = () => clearTimeout(timer);
              profileUnsubscribe = stop;
              return;
            }
            console.error('Could not load the account profile:', error);
            callback({
              status: 'signedIn',
              user: plainUser(firebaseUser),
              profile: null,
              claimsRole: tokenResult.claims.role || '',
              error: friendlyAuthError(error)
            });
          }
        );
        profileUnsubscribe = watchProfile();
      });

      return () => {
        authUnsubscribe();
        if (profileUnsubscribe) profileUnsubscribe();
        profileUnsubscribe = null;
      };
    },

    /** With an email address or a username. */
    async signIn(name, password) {
      const addresses = await addressesFor(name);
      let credential;
      for (let index = 0; !credential; index += 1) {
        try {
          credential = await signInWithEmailAndPassword(auth, addresses[index], password);
        } catch (error) {
          // A recovery address that was confirmed in the meantime is the second one.
          if (!addresses[index + 1] || !['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found'].includes(error.code)) throw error;
        }
      }
      rememberShared(name, password);
      await syncSignIn(credential.user);
      try {
        await updateDoc(doc(db, 'users', credential.user.uid), { lastLoginAt: serverTimestamp() });
      } catch (error) {
        // The users document may not exist yet for a brand new bootstrap account.
      }
      return plainUser(credential.user);
    },

    async signOut() {
      await firebaseSignOut(auth);
    },

    /** Returns what may be shown of the address the link went to. */
    async sendPasswordReset(name) {
      const addresses = (await addressesFor(name)).filter((address) => !usesInventedAddress(address));
      if (!addresses.length) throw new Error('No Google email was added to this username, so a link cannot be sent. Speak to the principal’s office: they can let you start again.');
      for (const address of addresses) await sendPasswordResetEmail(auth, address);
      return name.includes('@') ? name.trim() : addresses.map(hideAddress).join(' or ');
    },

    async sendVerificationEmail() {
      if (!auth.currentUser) throw new Error('You are not signed in.');
      await sendEmailVerification(auth.currentUser);
    },

    /** Reloads the signed-in user and forces a fresh token so rules see email_verified. */
    async refreshUser() {
      if (!auth.currentUser) return null;
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
      return plainUser(auth.currentUser);
    },

    async getBootstrapStatus() {
      const snapshot = await getDoc(doc(db, 'config', 'bootstrap'));
      return { completed: snapshot.exists() };
    },

    /**
     * Creates the very first principal account. Allowed exactly once by firestore.rules.
     */
    async bootstrapPrincipal({ displayName, email, password, phone }) {
      const passwordProblem = validatePassword(password);
      if (passwordProblem) throw new Error(passwordProblem);
      const status = await this.getBootstrapStatus();
      if (status.completed) throw new Error('First-time setup has already been completed. Please sign in.');

      const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
      await updateProfile(credential.user, { displayName: displayName.trim() });
      const uid = credential.user.uid;

      const batch = writeBatch(db);
      batch.set(doc(db, 'users', uid), {
        uid,
        email: email.trim().toLowerCase(),
        displayName: displayName.trim(),
        phone: (phone || '').trim(),
        role: ROLES.PRINCIPAL,
        roles: [ROLES.PRINCIPAL],
        designations: [{ title: 'Principal' }],
        createdAt: serverTimestamp(),
        createdByUid: uid
      });
      batch.set(doc(db, 'config', 'bootstrap'), {
        principalUid: uid,
        completedAt: serverTimestamp()
      });
      await batch.commit();

      // The principal now exists, so the remaining writes pass the isPrincipal() rule.
      const followUp = writeBatch(db);
      followUp.set(doc(db, 'staffProfiles', uid), {
        uid,
        displayName: displayName.trim(),
        position: 'Principal',
        department: 'School Management',
        subjects: [],
        qualifications: '',
        photoURL: '',
        email: email.trim().toLowerCase(),
        designations: [{ title: 'Principal' }],
        staffType: 'management',
        sortOrder: 0,
        visible: true,
        updatedAt: serverTimestamp()
      });
      followUp.set(
        doc(collection(db, 'auditLogs')),
        auditRecord({ uid, displayName, role: ROLES.PRINCIPAL }, 'system.bootstrap', `${displayName.trim()} completed first-time setup as principal`, {})
      );
      await followUp.commit();

      try {
        await sendEmailVerification(credential.user);
      } catch (error) {
        console.warn('Verification email not sent:', error.message);
      }
      return { uid };
    },

    /**
     * Creates a portal account.
     *
     * input: { displayName, email, password, phone,
     *          roles: ['teacher', 'parent', ...],
     *          designations: [{ title, department }],                     (staff)
     *          subjects, position, department,                            (teacher)
     *          classId, className, grade, admissionNo, gender, boarder,   (learner)
     *          linkedLearnerIds }                                         (parent)
     *
     * Only a principal may create principal or administrator accounts; firestore.rules enforces this too.
     */
    async provisionUser(input, actor) {
      const roles = [...new Set(input.roles && input.roles.length ? input.roles : input.role ? [input.role] : [])];
      const roleProblem = validateRoles(roles);
      if (roleProblem) throw new Error(roleProblem);
      const actorRoles = actor.roles || [actor.role];
      if ((roles.includes(ROLES.PRINCIPAL) || roles.includes(ROLES.ADMIN)) && !actorRoles.includes(ROLES.PRINCIPAL)) {
        throw new Error('Only the principal can create principal or administrator accounts.');
      }
      const passwordProblem = validatePassword(input.password);
      if (passwordProblem) throw new Error(passwordProblem);
      const isLearner = roles.includes(ROLES.LEARNER);
      if (isLearner && !input.classId) throw new Error("Choose the learner's class.");

      const email = input.email.trim().toLowerCase();
      const displayName = input.displayName.trim();
      const designations = (input.designations || []).filter((designation) => designation && designation.title);
      const secondaryApp = createSecondaryApp();
      let uid;
      try {
        const secondaryAuth = getAuth(secondaryApp);
        const credential = await createUserWithEmailAndPassword(secondaryAuth, email, input.password);
        uid = credential.user.uid;
        await updateProfile(credential.user, { displayName });
        try {
          await sendEmailVerification(credential.user);
        } catch (error) {
          console.warn('Verification email could not be sent to the new account:', error.message);
        }
        await signOutInstance(secondaryAuth);
      } finally {
        await releaseSecondaryApp(secondaryApp);
      }

      const batch = writeBatch(db);
      const userRecord = {
        uid,
        email,
        displayName,
        phone: (input.phone || '').trim(),
        role: primaryRole(roles),
        roles,
        designations,
        createdAt: serverTimestamp(),
        createdByUid: actor.uid
      };
      if (isLearner) {
        Object.assign(userRecord, {
          classId: input.classId,
          className: input.className || '',
          admissionNo: (input.admissionNo || '').trim(),
          gender: input.gender || ''
        });
      }
      if (mayTeach(roles)) userRecord.subjects = input.subjects || [];
      if (isStaffRoleSet(roles)) Object.assign(userRecord, { headOf: headOf(designations), calculates: setsCalculation(designations), department: input.department || headOf(designations)[0] || '' });
      if (roles.includes(ROLES.PARENT)) userRecord.linkedLearnerIds = input.linkedLearnerIds || [];
      batch.set(doc(db, 'users', uid), userRecord);

      // Subjects the whole class takes (set by teachers under Subject groups) apply to a new learner too.
      let classSubjects = [];
      if (isLearner && input.classId) {
        const classSnapshot = await getDoc(doc(db, 'classes', input.classId));
        classSubjects = classSnapshot.exists() ? classSnapshot.data().subjects || [] : [];
      }

      if (isLearner) {
        const learnerGrade = input.grade ? Number(input.grade) : null;
        batch.set(doc(db, 'learners', uid), {
          subjects: classSubjects,
          subjectIds: learnerGrade ? classSubjects.map((subject) => subjectGroupId(learnerGrade, subject)) : [],
          uid,
          fullName: displayName,
          email,
          classId: input.classId,
          className: input.className || '',
          grade: input.grade ? Number(input.grade) : null,
          admissionNo: (input.admissionNo || '').trim(),
          gender: input.gender || '',
          boarder: Boolean(input.boarder),
          lrcMember: false,
          lrcPortfolioIds: [],
          guardianUids: [],
          guardianNames: {},
          createdAt: serverTimestamp()
        });
      }

      if (isStaffRoleSet(roles)) {
        batch.set(doc(db, 'staffProfiles', uid), {
          ...staffProfileRecord({ uid, displayName, email, roles, designations, subjects: input.subjects || [], position: input.position, department: input.department }),
          qualifications: '',
          bio: '',
          photoURL: '',
          visible: true
        });
      }

      if (roles.includes(ROLES.PARENT)) {
        (input.linkedLearnerIds || []).forEach((learnerUid) => {
          batch.update(doc(db, 'learners', learnerUid), {
            guardianUids: arrayUnion(uid),
            [`guardianNames.${uid}`]: displayName
          });
        });
      }

      const designationText = designations.length ? ` (${designations.map(designationLabel).join(', ')})` : '';
      batch.set(
        doc(collection(db, 'auditLogs')),
        auditRecord(actor, 'account.created', `${rolesLabel(roles)} account created for ${displayName} (${email})${designationText}`, {
          targetUid: uid,
          roles
        })
      );
      await batch.commit();
      return { uid };
    },

    subscribeUsers(callback, onError) {
      return onSnapshot(
        query(collection(db, 'users'), orderBy('displayName')),
        (snapshot) => callback(snapshot.docs.map((userDoc) => ({ id: userDoc.id, ...normalizeTimestamps(userDoc.data()) }))),
        (error) => {
          console.error('Could not load users:', error);
          if (onError) onError(error);
        }
      );
    },

    /**
     * Changes an account's roles, designations and staff details.
     *   target   the current users document ({ uid, displayName, roles|role, ... })
     *   changes  { roles, designations, subjects, position, department, displayName, phone }
     * Keeps the public staff profile in step: it is created when a staff role is added and
     * hidden from the website when all staff roles are removed.
     */
    async saveAccount(target, changes, actor) {
      const previousRoles = rolesOf(target);
      const roles = changes.roles ? [...new Set(changes.roles)] : previousRoles;
      const roleProblem = validateRoles(roles);
      if (roleProblem) throw new Error(roleProblem);
      const actorRoles = actor.roles || [actor.role];
      const privileged = (list) => list.includes(ROLES.PRINCIPAL) || list.includes(ROLES.ADMIN);
      if (!actorRoles.includes(ROLES.PRINCIPAL) && (privileged(roles) || privileged(previousRoles) || privileged(target.rolesBeforeDisable || []))) {
        throw new Error('Only the principal can change principal or administrator accounts.');
      }
      if (target.uid === actor.uid && previousRoles.includes(ROLES.PRINCIPAL) && !roles.includes(ROLES.PRINCIPAL)) {
        throw new Error('You cannot remove your own principal role. Ask another principal account to do it.');
      }
      const comparableRoles = previousRoles.includes(ROLES.DISABLED) ? target.rolesBeforeDisable || [] : previousRoles;
      if (comparableRoles.length && comparableRoles.includes(ROLES.LEARNER) !== roles.includes(ROLES.LEARNER) && !roles.includes(ROLES.DISABLED)) {
        throw new Error('Learner accounts cannot be turned into staff or parent accounts (or the other way round). Create a separate account instead.');
      }

      const designations = (changes.designations || target.designations || []).filter((designation) => designation && designation.title);
      const update = {
        roles,
        role: primaryRole(roles),
        designations,
        headOf: headOf(designations),
        calculates: setsCalculation(designations),
        updatedAt: serverTimestamp()
      };
      const department = (changes.department ?? target.department) || headOf(designations)[0] || '';
      if (isStaffRoleSet(roles)) update.department = department;
      if (roles.includes(ROLES.DISABLED) && !previousRoles.includes(ROLES.DISABLED)) {
        update.rolesBeforeDisable = previousRoles;
      }
      ['subjects', 'displayName', 'phone'].forEach((field) => {
        if (changes[field] !== undefined) update[field] = changes[field];
      });

      const batch = writeBatch(db);
      batch.update(doc(db, 'users', target.uid), update);

      const staffNow = isStaffRoleSet(roles) && !roles.includes(ROLES.DISABLED);
      if (staffNow) {
        batch.set(
          doc(db, 'staffProfiles', target.uid),
          {
            ...staffProfileRecord({
              uid: target.uid,
              displayName: changes.displayName || target.displayName,
              email: target.email,
              schoolEmail: target.schoolEmail,
              roles,
              designations,
              subjects: changes.subjects || target.subjects || [],
              position: changes.position,
              department
            }),
            visible: true
          },
          { merge: true }
        );
      } else if (isStaffRoleSet(previousRoles)) {
        batch.set(doc(db, 'staffProfiles', target.uid), { visible: false, updatedAt: serverTimestamp() }, { merge: true });
      }

      const added = roles.filter((role) => !previousRoles.includes(role));
      const removed = previousRoles.filter((role) => !roles.includes(role));
      const parts = [];
      if (added.length) parts.push(`added ${rolesLabel(added)}`);
      if (removed.length) parts.push(`removed ${rolesLabel(removed)}`);
      if (changes.designations) parts.push(`positions: ${designations.map(designationLabel).join(', ') || 'none'}`);
      batch.set(
        doc(collection(db, 'auditLogs')),
        auditRecord(actor, added.length || removed.length ? 'account.role_changed' : 'account.updated', `${target.displayName}: ${parts.join('; ') || 'details updated'}`, {
          targetUid: target.uid,
          previousRoles,
          newRoles: roles
        })
      );
      await batch.commit();
    },

    async setUserRole(target, role, actor) {
      return this.saveAccount(target, { roles: [role] }, actor);
    },

    async updateUser(targetUid, changes, actor) {
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', targetUid), { ...changes, updatedAt: serverTimestamp() });
      batch.set(
        doc(collection(db, 'auditLogs')),
        auditRecord(actor, 'account.updated', `Account ${changes.displayName || targetUid} updated`, {
          targetUid,
          fields: Object.keys(changes)
        })
      );
      await batch.commit();
    },

    async linkParentToLearner(parent, learner, actor) {
      const batch = writeBatch(db);
      batch.update(doc(db, 'learners', learner.id), {
        guardianUids: arrayUnion(parent.uid),
        [`guardianNames.${parent.uid}`]: parent.displayName
      });
      batch.update(doc(db, 'users', parent.uid), { linkedLearnerIds: arrayUnion(learner.id) });
      batch.set(
        doc(collection(db, 'auditLogs')),
        auditRecord(actor, 'guardian.linked', `${parent.displayName} linked as guardian of ${learner.fullName}`, {
          parentUid: parent.uid,
          learnerUid: learner.id
        })
      );
      await batch.commit();
    },

    async unlinkParentFromLearner(parent, learner, actor) {
      const batch = writeBatch(db);
      batch.update(doc(db, 'learners', learner.id), {
        guardianUids: arrayRemove(parent.uid),
        [`guardianNames.${parent.uid}`]: deleteField()
      });
      batch.update(doc(db, 'users', parent.uid), { linkedLearnerIds: arrayRemove(learner.id) });
      batch.set(
        doc(collection(db, 'auditLogs')),
        auditRecord(actor, 'guardian.unlinked', `${parent.displayName} removed as guardian of ${learner.fullName}`, {
          parentUid: parent.uid,
          learnerUid: learner.id
        })
      );
      await batch.commit();
    },

    async updateOwnProfile(changes) {
      if (!auth.currentUser) throw new Error('You are not signed in.');
      const allowed = {};
      ['displayName', 'phone', 'photoURL'].forEach((field) => {
        if (changes[field] !== undefined) allowed[field] = changes[field];
      });
      // Photos are stored as compressed data URLs in Firestore, which are too long for the
      // Firebase Auth profile, so only the display name is copied to Auth.
      if (allowed.displayName) {
        await updateProfile(auth.currentUser, { displayName: allowed.displayName });
      }
      // The principal decides on the subjects of everybody, so also on the own ones.
      if (changes.subjects !== undefined) allowed.subjects = changes.subjects;
      await updateDoc(doc(db, 'users', auth.currentUser.uid), { ...allowed, updatedAt: serverTimestamp() });
    }
  };
}

export const authRepository = DATA_BACKEND === 'rest' ? createRestAuthRepository() : createFirebaseAuthRepository();
export default authRepository;
