/* The way of a teacher from the shared first sign-in to an own account, with the real functions of the website,
   the real rules, and the emulators for sign-in and database. Needs the emulators: npm run test:rules */
import { test, before, after } from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { createServer } from 'vite'; import { initializeTestEnvironment } from '@firebase/rules-unit-testing'; import { doc, getDoc, setDoc } from 'firebase/firestore';
const PROJECT = 'okatanasecondaryschool', FIRST = 'shared-word-1'; let vite, env, staff, changes, auth, names, fb;
const raw = async (path) => { let v; await env.withSecurityRulesDisabled(async (c) => { v = (await getDoc(doc(c.firestore(), path))).data(); }); return v; };
const codes = async () => (await (await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${PROJECT}/oobCodes`)).json()).oobCodes || [];
const first = (watch) => new Promise((y, n) => { const stop = watch((v) => { setTimeout(() => stop()); y(v); }, n); });
const actor = () => ({ uid: fb.auth.currentUser.uid, displayName: 'P Head', roles: ['principal'], role: 'principal' });
before(async () => {
  process.env.VITE_EMULATORS = '1'; vite = await createServer({ configFile: 'vite.config.js', server: { middlewareMode: true }, appType: 'custom', logLevel: 'error', define: { 'import.meta.env.VITE_EMULATORS': '"1"' } });
  env = await initializeTestEnvironment({ projectId: PROJECT, firestore: { host: '127.0.0.1', port: 8080, rules: fs.readFileSync('firestore.rules', 'utf8') } }); await env.clearFirestore(); await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } });
  fb = await vite.ssrLoadModule('/services/firebase.js'); auth = (await vite.ssrLoadModule('/services/authService.js')).authRepository; staff = (await vite.ssrLoadModule('/services/staffAccounts.js')).staffAccounts; changes = (await vite.ssrLoadModule('/services/staffChanges.js')).staffChanges; names = (await vite.ssrLoadModule('/services/usernames.js')).accountSecurity;
});
after(async () => { await env?.cleanup(); await vite?.close(); setTimeout(() => process.exit(), 500).unref(); });
test('from the shared sign-in to an own account, and back in after a forgotten password', async () => {
  await auth.bootstrapPrincipal({ displayName: 'P Head', email: 'head@x.com', password: 'principal1' }); await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'classes/c9'), { name: '9E' }));
  const list = JSON.parse(fs.readFileSync('public/data/staff.json')).people; for (const { id, ...p } of list.slice(0, 6)) await setDoc(doc(fb.db, 'staffRoster', id), { ...p, uid: '' }); await staff.createStartLogin(FIRST, null, actor());
  const two = list[1], five = list[4]; assert.deepEqual(two.headOf, ['Languages']);

  const made = await staff.makeCodes([two, five]), A = made[two.id], J = made[five.id]; assert.match(A, /^[A-HJKMNP-Z2-9]{8}$/); await changes.edit({ person: { ...five, displayName: five.name }, rosterItem: { ...five, uid: '' }, account: null, form: { ...five, designations: [], subjects: ['Oshindonga', 'Reading'] } }, { users: [], roster: list.slice(0, 6), codes: [{ id: J, personId: five.id }], classes: [] }, actor());

  await auth.signIn('Default_Teacher', FIRST); assert.equal((await raw('users/' + fb.auth.currentUser.uid)).role, 'starter');
  await assert.rejects(staff.openCode('ABCD-2345'), /not known/); await assert.rejects(staff.openCode('AB'), /not known/); const own = await staff.openCode(` ${A.slice(0, 4).toLowerCase()} - ${A.slice(4)}`); assert.deepEqual([own.id, own.name, own.designations.length], [two.id, two.name, 1]); assert.equal(await staff.isFree('angela'), true);
  await assert.rejects(staff.claim({ person: own, username: 'angela', password: FIRST }), /everybody knows/); await assert.rejects(staff.claim({ person: own, username: 'default_x', password: 'own-word-22' }), /of your own/); await assert.rejects(staff.claim({ person: { ...own, id: five.id, name: five.name }, username: 'angela', password: 'own-word-22' }), /just used/); assert.equal(await raw('usernames/angela'), undefined);
  await staff.claim({ person: own, username: 'Angela.E', password: 'own-word-22', email: 'Angela@gmail.com' });
  const a = fb.auth.currentUser.uid, t = await raw('users/' + a), card = await raw('staffProfiles/' + a); assert.deepEqual([t.role, t.headOf, t.department, t.email, t.displayName], ['teacher', ['Languages'], 'Languages', 'angela@gmail.com', two.name]); assert.equal(fb.auth.currentUser.email, 'angela@gmail.com'); assert.equal(card.email, 'aekandjo@okatanass.com'); assert.equal(card.staffType, 'management'); assert.doesNotMatch(JSON.stringify(card), /gmail/);

  await auth.signIn('default_teacher', FIRST); await assert.rejects(staff.openCode(A), /used already/); await assert.rejects(staff.claim({ person: own, username: 'angela2', password: 'own-word-22' }), /just used/); assert.equal(await staff.isFree('angela2'), true);
  const second = await staff.openCode(J); assert.deepEqual(second.subjects, ['Oshindonga', 'Reading']); await assert.rejects(staff.claim({ person: second, username: 'angela.e', password: 'own-word-22' }), /taken/); await staff.claim({ person: second, username: 'justina', password: 'own-word-33' }); const j = fb.auth.currentUser.uid;

  await auth.signIn('head@x.com', 'principal1'); const claims = await first(staff.subscribeClaims); assert.equal(claims.length, 2); for (const c of claims) await staff.settle(c, [{ id: 'c9', name: '9E' }]); assert.equal((await raw('classes/c9')).classTeacherUid, j); assert.equal((await raw('staffRoster/' + two.id)).uid, a);

  assert.equal(await auth.sendPasswordReset('angela.e'), 'an•••@gmail.com'); const c = (await codes()).filter((x) => x.requestType === 'PASSWORD_RESET').at(-1); assert.equal(c.email, 'angela@gmail.com'); await fetch(`${c.oobLink}&newPassword=new-word-44`);
  await assert.rejects(auth.signIn('angela.e', 'own-word-22')); await auth.signIn('angela.e', 'new-word-44'); await assert.rejects(auth.sendPasswordReset('justina'), /No Google email/);

  await auth.signIn('justina', 'own-word-33'); await names.setUsername('Justina_A', await raw('users/' + j)); await assert.rejects(names.setRecoveryEmail('j@gmail.com', 'wrong-word', await raw('users/' + j)), /not correct/); await names.setRecoveryEmail('j@gmail.com', 'own-word-33', await raw('users/' + j)); assert.equal((await raw('usernames/justina_a')).pending, 'j@gmail.com'); assert.equal(await raw('usernames/justina'), undefined);
  const v = (await codes()).filter((x) => /VERIFY_AND_CHANGE/.test(x.requestType)).at(-1); await fetch(v.oobLink); await auth.signOut(); await auth.signIn('justina_a', 'own-word-33'); assert.deepEqual(await raw('usernames/justina_a'), { uid: j, email: 'j@gmail.com' }); const n = await raw('users/' + j); assert.equal(n.email, 'j@gmail.com'); assert.equal(n.schoolEmail, 'janyala@okatanass.com');
  await names.setPassword('own-word-33', 'word-55-new'); await auth.signIn('justina_a', 'word-55-new');

  await auth.signIn('head@x.com', 'principal1'); await staff.startAgain({ rosterId: five.id, uid: j, name: five.name, code: J }, actor()); assert.equal(await raw('staffCodes/' + J), undefined); assert.equal(await raw('staffClaims/' + five.id), undefined); assert.ok((await staff.makeCodes([five]))[five.id]); assert.equal((await raw('users/' + j)).role, 'disabled'); assert.equal(await raw('usernames/justina_a'), undefined); assert.equal((await raw('staffRoster/' + five.id)).uid, '');
  const start = await first(staff.subscribeStartLogin); await staff.switchStartLogin(start, false, actor()); await staff.createStartLogin('another-word-2', start, actor()); await assert.rejects(auth.signIn('default_teacher', FIRST)); await auth.signIn('default_teacher', 'another-word-2'); assert.equal((await first(staff.subscribeRoster)).length, 6);
});

test('a teacher leaves, and the new teacher takes over the class, the timetable and the work', async () => {
  await auth.signIn('head@x.com', 'principal1'); const roster = await first(staff.subscribeRoster), before = roster.find((p) => p.name === 'Angela Ekandjo'), a = before.uid, account = { ...(await raw('users/' + a)), uid: a };
  await env.withSecurityRulesDisabled(async (c) => { const db = c.firestore(); await setDoc(doc(db, 'timetables/c9'), { days: { 1: { 1: { subject: 'English', teacherName: before.name }, 2: { subject: 'Biology', teacherName: 'Somebody Else' } } } }); await setDoc(doc(db, 'hubClasses/k1'), { owner: a, name: '9E English' }); await setDoc(doc(db, 'activities/t1'), { teacherId: a, teacherName: before.name, title: 'Essay', classId: 'c9' }); });
  const person = { name: 'Selma Iipinge', role: 'teacher', designations: [], subjects: ['English'], department: 'Languages', classTeacher: '9E', schoolEmail: 'siipinge@okatanass.com', photo: '' }, classes = [{ id: 'c9', name: '9E' }], old = changes.snapshot({ ...before, displayName: before.name }, account, before, classes);
  const id = await changes.saveDraft({ old, person, reason: 'Retired' }, actor()); assert.equal((await raw('users/' + a)).role, 'teacher'); await assert.rejects(changes.publish({ id, old, person, reason: '' }, { users: [account], roster, codes: [], classes }, actor()), /why/);
  const personId = await changes.publish({ id, old, person, reason: 'Retired' }, { users: [account], roster, codes: [], classes }, actor()); assert.equal(personId, 'selma-iipinge');
  assert.equal((await raw('users/' + a)).role, 'disabled'); assert.equal(await raw('staffRoster/' + before.id), undefined); assert.equal((await raw('classes/c9')).classTeacherName, person.name); const day = (await raw('timetables/c9')).days[1]; assert.deepEqual([day[1].teacherName, day[2].teacherName], [person.name, 'Somebody Else']);

  const code = (await staff.makeCodes([{ ...(await raw('staffRoster/' + personId)), id: personId }]))[personId]; await auth.signIn('default_teacher', 'another-word-2'); await staff.claim({ person: await staff.openCode(code), username: 'selma', password: 'own-word-66' }); const u = fb.auth.currentUser.uid; await assert.rejects(changes.handOver({ ...(await raw('staffChanges/' + id)), id }, u, { uid: u, displayName: person.name }));
  await auth.signIn('head@x.com', 'principal1'); for (const c of await first(staff.subscribeClaims)) if (c.id === personId) await staff.settle(c, classes); const change = { ...(await raw('staffChanges/' + id)), id }; assert.equal(change.handOver, true); await changes.handOver(change, u, actor());
  assert.equal((await raw('hubClasses/k1')).owner, u); assert.deepEqual([(await raw('activities/t1')).teacherId, (await raw('activities/t1')).teacherName], [u, person.name]); assert.equal((await raw('classes/c9')).classTeacherUid, u); assert.equal((await raw('staffChanges/' + id)).handOver, false);
});
