/* The way of a teacher from the shared first sign-in to an own account, with the real functions of the website,
   the real rules, and the emulators for sign-in and database. Needs the emulators: npm run test:rules */
import { test, before, after } from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { createServer } from 'vite'; import { initializeTestEnvironment } from '@firebase/rules-unit-testing'; import { doc, getDoc, setDoc } from 'firebase/firestore';
const PROJECT = 'okatanasecondaryschool', FIRST = 'shared-word-1'; let vite, env, staff, auth, names, fb;
const raw = async (path) => { let v; await env.withSecurityRulesDisabled(async (c) => { v = (await getDoc(doc(c.firestore(), path))).data(); }); return v; };
const codes = async () => (await (await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${PROJECT}/oobCodes`)).json()).oobCodes || [];
const first = (watch) => new Promise((y, n) => { const stop = watch((v) => { setTimeout(() => stop()); y(v); }, n); });
const actor = () => ({ uid: fb.auth.currentUser.uid, displayName: 'P Head', roles: ['principal'], role: 'principal' });
before(async () => {
  process.env.VITE_EMULATORS = '1'; vite = await createServer({ configFile: 'vite.config.js', server: { middlewareMode: true }, appType: 'custom', logLevel: 'error', define: { 'import.meta.env.VITE_EMULATORS': '"1"' } });
  env = await initializeTestEnvironment({ projectId: PROJECT, firestore: { host: '127.0.0.1', port: 8080, rules: fs.readFileSync('firestore.rules', 'utf8') } }); await env.clearFirestore(); await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } });
  fb = await vite.ssrLoadModule('/src/services/firebase.js'); auth = (await vite.ssrLoadModule('/src/services/authService.js')).authRepository; staff = (await vite.ssrLoadModule('/src/services/staffAccounts.js')).staffAccounts; names = (await vite.ssrLoadModule('/src/services/usernames.js')).accountSecurity;
});
after(async () => { await env?.cleanup(); await vite?.close(); setTimeout(() => process.exit(), 500).unref(); });
test('from the shared sign-in to an own account, and back in after a forgotten password', async () => {
  await auth.bootstrapPrincipal({ displayName: 'P Head', email: 'head@x.com', password: 'principal1' }); await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'classes/c9'), { name: '9E' }));
  const list = JSON.parse(fs.readFileSync('public/data/staff.json')).people; for (const p of list.slice(0, 6)) await staff.savePerson(p); await staff.createStartLogin(FIRST, null, actor());
  const two = list[1], five = list[4]; assert.deepEqual(two.headOf, ['Languages']);

  await auth.signIn('Default_Teacher', FIRST); assert.equal((await raw('users/' + fb.auth.currentUser.uid)).role, 'starter'); assert.equal((await first(staff.subscribeRoster)).length, 6);
  await assert.rejects(staff.claim({ person: two, username: 'angela', password: FIRST }), /everybody knows/); await assert.rejects(staff.claim({ person: two, username: 'default_x', password: 'own-word-22' }), /of your own/);
  await staff.claim({ person: two, username: 'Angela.E', password: 'own-word-22', email: 'Angela@gmail.com' });
  const a = fb.auth.currentUser.uid, u = await raw('users/' + a); assert.equal(u.role, 'pending'); assert.equal(u.email, 'angela@gmail.com'); assert.equal(fb.auth.currentUser.email, 'angela@gmail.com');

  await auth.signIn('default_teacher', FIRST); await assert.rejects(staff.claim({ person: two, username: 'angela2', password: 'own-word-22' }), /just taken/); assert.equal(await raw('usernames/angela2'), undefined);
  await assert.rejects(staff.claim({ person: five, username: 'angela.e', password: 'own-word-22' }), /taken/); await staff.claim({ person: five, username: 'justina', password: 'own-word-33' }); const j = fb.auth.currentUser.uid;

  await auth.signIn('head@x.com', 'principal1'); const claims = await first(staff.subscribeClaims); assert.equal(claims.length, 2);
  for (const c of claims) await staff.confirm(c, list.find((p) => p.id === c.id), [{ id: 'c9', name: '9E' }], actor());
  const t = await raw('users/' + a); assert.deepEqual([t.role, t.headOf, t.department], ['teacher', ['Languages'], 'Languages']); const card = await raw('staffProfiles/' + a); assert.equal(card.email, 'aekandjo@okatanass.com'); assert.doesNotMatch(JSON.stringify(card), /gmail/); assert.equal((await raw('classes/c9')).classTeacherUid, j); assert.equal((await first(staff.subscribeClaims)).length, 0);

  assert.equal(await auth.sendPasswordReset('angela.e'), 'an•••@gmail.com'); const c = (await codes()).filter((x) => x.requestType === 'PASSWORD_RESET').at(-1); assert.equal(c.email, 'angela@gmail.com'); await fetch(`${c.oobLink}&newPassword=new-word-44`);
  await assert.rejects(auth.signIn('angela.e', 'own-word-22')); await auth.signIn('angela.e', 'new-word-44'); await assert.rejects(auth.sendPasswordReset('justina'), /No Google email/);

  await auth.signIn('justina', 'own-word-33'); await names.setUsername('Justina_A', await raw('users/' + j)); await assert.rejects(names.setRecoveryEmail('j@gmail.com', 'wrong-word', await raw('users/' + j)), /not correct/); await names.setRecoveryEmail('j@gmail.com', 'own-word-33', await raw('users/' + j)); assert.equal((await raw('usernames/justina_a')).pending, 'j@gmail.com'); assert.equal(await raw('usernames/justina'), undefined);
  const v = (await codes()).filter((x) => /VERIFY_AND_CHANGE/.test(x.requestType)).at(-1); await fetch(v.oobLink); await auth.signOut(); await auth.signIn('justina_a', 'own-word-33'); assert.deepEqual(await raw('usernames/justina_a'), { uid: j, email: 'j@gmail.com' }); const n = await raw('users/' + j); assert.equal(n.email, 'j@gmail.com'); assert.equal(n.schoolEmail, 'janyala@okatanass.com');
  await names.setPassword('own-word-33', 'word-55-new'); await auth.signIn('justina_a', 'word-55-new');

  await auth.signIn('head@x.com', 'principal1'); await staff.startAgain({ rosterId: five.id, uid: j, name: five.name }, actor()); assert.equal((await raw('users/' + j)).role, 'disabled'); assert.equal(await raw('usernames/justina_a'), undefined); assert.equal((await raw('staffRoster/' + five.id)).uid, '');
  const start = await first(staff.subscribeStartLogin); await staff.switchStartLogin(start, false, actor()); await staff.createStartLogin('another-word-2', start, actor()); await assert.rejects(auth.signIn('default_teacher', FIRST)); await auth.signIn('default_teacher', 'another-word-2'); assert.equal((await first(staff.subscribeRoster)).length, 6);
});
