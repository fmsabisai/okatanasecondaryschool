/* A browser with the real website and the demo school in the small stand-in for Firebase (demo/vite.config.mjs on port 5300).
   For tests and for the films of the guide. */
import fs from 'node:fs'; import { prepareDemo } from '../src/services/demoData.js';
export const SITE = 'http://localhost:5300', PASS = 'practice-1';
export const school = (now = Date.now()) => { const d = prepareDemo(JSON.parse(fs.readFileSync(new URL('../public/data/demo-school.json', import.meta.url))), now); return { docs: { ...d.docs, 'config/demo': { on: true, changedAt: now - 36e5, changedByName: 'Mr Elias Namwandi' }, 'config/demoAccounts': { code: d.code, list: d.accounts.map(({ username, name, role, detail }) => ({ username, name, role, detail, password: PASS })) } }, rtdb: d.rtdb, accounts: Object.fromEntries(d.accounts.map((a) => [a.uid, { email: a.email, password: PASS, displayName: a.name }])) }; };
export const uid = (u) => (u === 'default_teacher' ? 'demo-first-sign-in' : `demo-${u.slice(5)}`);
/** Opens a page of the website as this user ('' is nobody). state: the database, only needed the first time. */
export async function as(page, user, path, { state, demo = false } = {}) {
  await page.goto(`${SITE}/favicon.ico`); await page.evaluate((s, id, d) => { if (s) localStorage.setItem('fake-firebase', s); if (id) sessionStorage.setItem('fake-user', id); else sessionStorage.removeItem('fake-user'); localStorage.setItem('okatana-demo', d ? '1' : '0'); sessionStorage.setItem('helper-hello', '1'); }, state ? JSON.stringify(state) : '', user ? uid(user) : '', demo); await page.goto(SITE + path);
}
