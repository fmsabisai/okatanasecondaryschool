/**
 * Sends the personal codes to the school addresses of the teachers.
 *
 * The free plan of Firebase cannot send own mail, so a small script on okatanass.com does it
 * (hostinger/portal-mail.php). It gets only the codes and the sign-in of the principal; the names,
 * addresses and the text are not taken from here, so nobody can use it to write to somebody else.
 */
import { doc, writeBatch } from 'firebase/firestore';
import { auth, db, isDemo } from './firebase.js';

const SCRIPT = 'https://okatanass.com/portal-mail.php';
const AT_A_TIME = 4;

export const staffMail = {
  /** Returns { sent: [code], failed: [{ code, reason }] }. onProgress gets the number that was handled. */
  async send(codes, onProgress = () => {}) {
    const result = { sent: [], failed: [] };
    for (let index = 0; index < codes.length; index += AT_A_TIME) {
      const group = codes.slice(index, index + AT_A_TIME);
      let answer;
      try {
        if (isDemo) {
          // The demo never writes to real people.
          answer = { sent: group, failed: [] };
        } else {
        const response = await fetch(SCRIPT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await auth.currentUser.getIdToken()}` },
          body: JSON.stringify({ codes: group })
        });
        answer = await response.json();
        if (!response.ok) throw new Error(answer.error);
        }
      } catch (error) {
        const reason = error instanceof TypeError || error instanceof SyntaxError ? 'okatanass.com did not answer. Check the internet connection and try again.' : error.message;
        answer = { sent: [], failed: group.map((code) => ({ code, reason })) };
      }
      result.sent.push(...answer.sent);
      result.failed.push(...answer.failed);
      if (answer.sent.length) {
        const batch = writeBatch(db);
        answer.sent.forEach((code) => batch.update(doc(db, 'staffCodes', code), { mailedAt: Date.now() }));
        await batch.commit().catch((error) => console.warn('The time of the mail was not saved:', error.message));
      }
      onProgress(Math.min(index + AT_A_TIME, codes.length));
    }
    return result;
  }
};
