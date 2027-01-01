/**
 * Firebase initialisation.
 *
 * This is the only file in the application that knows the Firebase project
 * configuration. Every other module imports the initialised service handles
 * from here, which keeps the migration to the Hostinger Node.js stack a matter
 * of switching VITE_DATA_BACKEND to "rest" (see services/rest/).
 *
 * The web API key below is a public identifier, not a secret. Access to data is
 * controlled by firestore.rules and database.rules.json.
 *
 * Firebase Cloud Storage is deliberately NOT used, so the project runs on the free
 * Spark plan. Photos are compressed into Firestore documents and videos/documents
 * are shared as Google Drive or YouTube links (see utils/media.js).
 */

import { initializeApp, getApps, deleteApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, browserLocalPersistence, setPersistence } from 'firebase/auth';
import {
  connectFirestoreEmulator,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  memoryLocalCache
} from 'firebase/firestore';
import { getDatabase } from 'firebase/database';

export const firebaseConfig = {
  apiKey: 'AIzaSyDssukUEhpn95oBoEdYxJunpKU9s7-Fimo',
  authDomain: 'okatanasecondaryschool.firebaseapp.com',
  databaseURL: 'https://okatanasecondaryschool-default-rtdb.firebaseio.com',
  projectId: 'okatanasecondaryschool',
  storageBucket: 'okatanasecondaryschool.firebasestorage.app',
  messagingSenderId: '861353271013',
  appId: '1:861353271013:web:4c3caf9d0b864ab78b3e0c',
  measurementId: 'G-CXX88CKKD7'
};

/** The separate project of the demo mode. It holds only invented people and marks (see services/demo.js). */
export const demoConfig = {
  apiKey: 'AIzaSyCJUTg1Bm0fYIiBEmVyZNA9AONr5LDml8U',
  authDomain: 'okatana-demo-school.firebaseapp.com',
  databaseURL: 'https://okatana-demo-school-default-rtdb.firebaseio.com',
  projectId: 'okatana-demo-school',
  storageBucket: 'okatana-demo-school.firebasestorage.app',
  messagingSenderId: '987647883612',
  appId: '1:987647883612:web:d84788d35e36b6d773e999'
};

const DEMO_KEY = 'okatana-demo';
/** Is this browser in the demo now? It changes only with enterDemo and leaveDemo, which load the page again. */
export const isDemo = (() => {
  try {
    return localStorage.getItem(DEMO_KEY) === '1';
  } catch {
    return false;
  }
})();
export function setDemoFlag(on) {
  try {
    if (on) localStorage.setItem(DEMO_KEY, '1');
    else localStorage.removeItem(DEMO_KEY);
  } catch {
    /* private window: the demo needs storage */
  }
}
const activeConfig = isDemo ? demoConfig : firebaseConfig;

export const DATA_BACKEND = (import.meta.env.VITE_DATA_BACKEND || 'firebase').toLowerCase();
export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '';

export const app = getApps().find((existing) => existing.name === '[DEFAULT]') || initializeApp(activeConfig);

export const auth = getAuth(app);
setPersistence(auth, browserLocalPersistence).catch((error) => {
  console.warn('Auth persistence could not be set to local storage:', error.message);
});

function createFirestore() {
  try {
    // Offline cache shared across tabs: dashboards open instantly from cache and
    // keep receiving live snapshot updates when the network returns.
    return initializeFirestore(app, {
      localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() })
    });
  } catch (error) {
    console.warn('Persistent Firestore cache unavailable, falling back to memory cache:', error.message);
    return initializeFirestore(app, { localCache: memoryLocalCache() });
  }
}

export const db = createFirestore();

// Only for tests/accounts.mjs, which runs the real account functions against the emulators.
const EMULATORS = import.meta.env.VITE_EMULATORS === '1';
function useEmulators(ofAuth, ofDb) {
  connectAuthEmulator(ofAuth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(ofDb, '127.0.0.1', 8080);
}
if (EMULATORS) useEmulators(auth, db);
export const rtdb = getDatabase(app);

/**
 * Google Analytics is loaded only in browsers that support it and only in production,
 * so local development traffic does not pollute the school's statistics.
 */
export async function initAnalytics() {
  if (!import.meta.env.PROD || isDemo || typeof window === 'undefined') {
    return null;
  }
  try {
    const { getAnalytics, isSupported } = await import('firebase/analytics');
    if (await isSupported()) {
      return getAnalytics(app);
    }
  } catch (error) {
    console.warn('Analytics not started:', error.message);
  }
  return null;
}

/**
 * The principal provisions new accounts from the browser. Creating a user with the
 * client SDK signs that new user in, which would sign the principal out. To avoid that,
 * account creation runs on a short-lived secondary Firebase app with its own Auth
 * instance. The caller must call releaseSecondaryApp() when finished.
 */
export function createSecondaryApp() {
  const name = `provisioning-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const secondary = initializeApp(activeConfig, name);
  if (EMULATORS) useEmulators(getAuth(secondary), getFirestore(secondary));
  return secondary;
}

export async function releaseSecondaryApp(secondaryApp) {
  if (secondaryApp) {
    await deleteApp(secondaryApp);
  }
}
