/**
 * Okatana Secondary School portal — Cloud Functions.
 *
 * syncRoleClaims
 *   Whenever /users/{uid} is created, changed or deleted, the `role` field is
 *   copied into the user's Firebase Auth custom claims as { role, roleVersion }.
 *   The web app listens to the same users document and refreshes its ID token
 *   when the role changes, so a role assigned by the principal reaches the
 *   person's browser within seconds. Setting role to "disabled" also disables
 *   the Auth account so the person can no longer sign in at all.
 *
 * Deploy with:  deploy.bat all     (requires the Firebase Blaze plan)
 */

import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { logger } from 'firebase-functions';

initializeApp();

// Firestore triggers must run in the same location as the Firestore database.
// The location is shown in the Firebase console under Firestore Database > Settings.
// Set FIRESTORE_TRIGGER_REGION in functions/.env if it is not us-central1 (nam5).
const TRIGGER_REGION = process.env.FIRESTORE_TRIGGER_REGION || 'us-central1';

const VALID_ROLES = new Set(['principal', 'admin', 'teacher', 'hostel', 'parent', 'learner', 'disabled']);
const ROLE_ORDER = ['disabled', 'principal', 'admin', 'teacher', 'hostel', 'parent', 'learner'];

function rolesOf(data) {
  if (!data) return [];
  const list = Array.isArray(data.roles) && data.roles.length ? data.roles : data.role ? [data.role] : [];
  return list.filter((role) => VALID_ROLES.has(role));
}

function primaryRole(roles) {
  return ROLE_ORDER.find((role) => roles.includes(role)) || 'disabled';
}

export const syncRoleClaims = onDocumentWritten(
  { document: 'users/{uid}', region: TRIGGER_REGION },
  async (event) => {
    const uid = event.params.uid;
    const before = event.data?.before?.exists ? event.data.before.data() : null;
    const after = event.data?.after?.exists ? event.data.after.data() : null;
    const auth = getAuth();

    // Users document deleted: remove role claims and disable the account.
    if (!after) {
      try {
        await auth.setCustomUserClaims(uid, { role: 'disabled', roleVersion: Date.now() });
        await auth.updateUser(uid, { disabled: true });
        logger.info(`Users document deleted for ${uid}; account disabled.`);
      } catch (error) {
        if (error.code === 'auth/user-not-found') {
          logger.info(`Auth account ${uid} no longer exists; nothing to disable.`);
          return;
        }
        throw error;
      }
      return;
    }

    const newRoles = rolesOf(after);
    const newRole = newRoles.length ? primaryRole(newRoles) : 'disabled';
    const oldRoles = rolesOf(before);
    const signature = [...newRoles].sort().join(',');

    if (signature === [...oldRoles].sort().join(',') && after.claimsSyncedRoles === signature) {
      return;
    }

    try {
      await auth.setCustomUserClaims(uid, { role: newRole, roles: newRoles, roleVersion: Date.now() });
      await auth.updateUser(uid, { disabled: newRole === 'disabled' });

      await getFirestore()
        .doc(`users/${uid}`)
        .set(
          {
            claimsSyncedRole: newRole,
            claimsSyncedRoles: signature,
            claimsSyncedAt: FieldValue.serverTimestamp()
          },
          { merge: true }
        );

      await getFirestore().collection('auditLogs').add({
        type: 'role.claims_synced',
        actorUid: 'system',
        actorName: 'Cloud Function',
        targetUid: uid,
        summary: `Roles for ${after.displayName || after.email || uid} set to ${newRoles.join(', ') || 'none'}`,
        details: { previousRoles: oldRoles, newRoles },
        createdAt: FieldValue.serverTimestamp()
      });

      logger.info(`Role claim for ${uid} set to ${newRole}.`);
    } catch (error) {
      if (error.code === 'auth/user-not-found') {
        logger.warn(`Users document ${uid} has no matching Auth account.`);
        return;
      }
      throw error;
    }
  }
);
