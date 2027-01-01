/* The page asks again when the database refuses for a moment after the sign-in. node --test tests/session.mjs */
import test from 'node:test'; import assert from 'node:assert/strict'; import { build } from 'esbuild';
const S = globalThis.__s = { plan: [], live: 0, asked: 0 };
const firestore = `const S = globalThis.__s; export const onSnapshot = (d, ok, no) => { S.asked++; S.live++; const r = S.plan.shift() ?? 'ok'; let on = true; queueMicrotask(() => on && (r === 'no' ? (S.live--, on = false, no({ code: 'permission-denied', message: 'x' })) : ok({ exists: () => true, id: 'u', data: () => ({ role: 'principal' }) }))); return () => { if (on) { on = false; S.live--; } }; };`;
const auth = `export const onAuthStateChanged = (a, f) => { queueMicrotask(() => f(globalThis.__user)); return () => {}; };`;
const source = (await import('node:fs')).readFileSync(new URL('../src/services/authService.js', import.meta.url), 'utf8');
const names = (from) => [...source.matchAll(new RegExp(`import \\{([^}]*)\\} from '${from}'`, 'g'))].flatMap((m) => m[1].split(',').map((x) => x.trim().split(' as ')[0])).filter(Boolean);
const rest = (code, from) => code + [...new Set(names(from))].filter((n) => !new RegExp(`\\b${n} =`).test(code)).map((n) => `export const ${n} = () => ({});`).join('');
const out = await build({ entryPoints: [new URL('../src/services/authService.js', import.meta.url).pathname], bundle: true, write: false, format: 'esm', platform: 'neutral', loader: { '.js': 'js' }, logLevel: 'error', plugins: [{ name: 'stub', setup(b) {
  b.onResolve({ filter: /./ }, (a) => (a.kind === 'entry-point' ? null : { path: a.path, namespace: 's' }));
  b.onLoad({ filter: /./, namespace: 's' }, (a) => ({ contents: rest(a.path === 'firebase/firestore' ? firestore : a.path === 'firebase/auth' ? auth : a.path.endsWith('firebase.js') ? `export const auth = {}, db = {}, DATA_BACKEND = 'firebase'; export const createSecondaryApp = () => ({}), releaseSecondaryApp = () => ({});` : '', a.path.replace(/[.]/g, '\\.')), loader: 'js' })); } }] });
let code = out.outputFiles[0].text; globalThis.window ??= { location: { origin: '' } };
const { createFirebaseAuthRepository } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
globalThis.__user = { uid: 'u', email: 'x', getIdTokenResult: async () => ({ claims: {} }), getIdToken: async () => 't', providerData: [], metadata: {} };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const go = (plan) => { Object.assign(S, { plan, live: 0, asked: 0 }); const seen = []; return { seen, stop: createFirebaseAuthRepository().subscribeSession((s) => seen.push(s)) }; };
test('refused twice, then the account is there', async () => { const { seen, stop } = go(['no', 'no', 'ok']); await wait(2600); assert.equal(seen.at(-1).profile.role, 'principal'); assert.equal(seen.filter((s) => s.error).length, 0); assert.equal(S.asked, 3); stop(); assert.equal(S.live, 0); });
test('always refused is said in the end', async () => { const { seen, stop } = go(Array(9).fill('no')); await wait(4800); assert.ok(seen.at(-1).error); assert.equal(S.asked, 4); stop(); });
test('leaving the page stops asking', async () => { const { stop } = go(['no', 'ok']); await wait(100); stop(); await wait(1000); assert.equal(S.asked, 1); assert.equal(S.live, 0); });
