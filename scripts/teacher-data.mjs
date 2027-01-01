/* In Cloud Shell, in the folder of the website:  node scripts/teacher-data.mjs <id in the list of teachers>
   Saves a copy of the whole database in ~/okatana-copies and shows everything that belongs to the account of that teacher.
   With "families" as well: also all accounts of learners and parents (never one that belongs to staff too).
   Nothing is changed without --remove <number of documents it showed>. */
import { execSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const args = process.argv.slice(2), at = args.indexOf('--remove'), flag = at < 0 ? '' : '--remove', count = args[at + 1], [id, more] = at < 0 ? args : args.slice(0, at), P = 'okatanasecondaryschool', ROOT = `projects/${P}/databases/(default)/documents`, API = 'https://firestore.googleapis.com/v1/';
const token = execSync('gcloud auth print-access-token', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
const ask = async (url, body, method = body ? 'POST' : 'GET') => { const r = await fetch(url, { method, headers: { Authorization: `Bearer ${token}`, 'x-goog-user-project': P, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }); const j = await r.json(); if (!r.ok) throw Error(`${r.status} ${j.error?.message || JSON.stringify(j)}`); return j; };
const plain = (v) => { const [k, x] = Object.entries(v)[0]; return k === 'mapValue' ? fields(x.fields) : k === 'arrayValue' ? (x.values || []).map(plain) : k === 'integerValue' ? +x : x; }, fields = (f = {}) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, plain(v)]));
const all = {}, raw = {};
async function walk(parent) {
  let next = '', ids = [];
  do { const r = await ask(`${API}${parent}:listCollectionIds`, { pageSize: 100, pageToken: next }); ids.push(...(r.collectionIds || [])); next = r.nextPageToken; } while (next);
  for (const c of ids) { let page = ''; do {
    const r = await ask(`${API}${parent}/${c}?pageSize=300&showMissing=true&pageToken=${encodeURIComponent(page)}`);
    for (const d of r.documents || []) { if (d.createTime) { const p = d.name.slice(ROOT.length + 1); all[p] = fields(d.fields); raw[p] = d.fields || {}; } }
    await Promise.all((r.documents || []).map((d) => (['timetableImports', 'auditLogs', 'staffCodes', 'usernames'].includes(c) && c !== 'timetableImports' ? null : walk(d.name)))); page = r.nextPageToken || '';
  } while (page); }
}
await walk(ROOT);
const folder = path.join(os.homedir(), 'okatana-copies'); fs.mkdirSync(folder, { recursive: true, mode: 0o700 }); const copy = path.join(folder, new Date().toISOString().replace(/[:.]/g, '-') + '.json'); fs.writeFileSync(copy, JSON.stringify(raw), { mode: 0o600 });
console.log(`${Object.keys(all).length} documents copied to ${copy}`);
const person = all['staffRoster/' + id]; if (!person) throw Error('Nobody has this id in the list of teachers.');
const words = (n) => String(n || '').toLowerCase().replace(/\b(mr|mrs|ms|miss|dr)\b\.?/g, '').split(/[^a-z]+/).filter(Boolean).sort().join(' ');
const people = Object.entries(all).filter(([p]) => /^users\/[^/]+$/.test(p)), rolesOf = (d) => [...new Set([d.role, ...(d.roles || [])])].filter(Boolean), FAMILY = ['learner', 'parent'];
const own = people.filter(([p, d]) => p === 'users/' + person.uid || d.rosterId === id || words(d.displayName) === words(person.name));
const family = more === 'families' ? people.filter(([p, d]) => !own.some(([x]) => x === p) && rolesOf(d).length && rolesOf(d).every((x) => FAMILY.includes(x))) : [], users = [...own, ...family];
console.log('ALL ACCOUNTS'); for (const [p, d] of people) console.log(' ', users.some(([x]) => x === p) ? 'REMOVE' : 'keep  ', p.slice(6, 12), d.displayName, '|', rolesOf(d).join('+'), d.requestedRole ? '| asked for ' + d.requestedRole : '');
console.log('LIST', JSON.stringify({ ...person, schoolEmail: person.schoolEmail ? 'yes' : 'no' }));
const uids = users.map(([p]) => p.slice(6)), has = (x) => uids.some((u) => JSON.stringify(x).includes(u));
/* Documents of the account itself and of its teaching, with everything under them. Others only mention it. */
const OWNER = ['owner', 'teacherId', 'teacherUid', 'authorUid', 'createdByUid', 'createdBy', 'uid', 'by', 'learnerUid', 'learnerId', 'parentUid', 'guardianUid', 'requestedByUid'];
const mine = new Set(Object.keys(all).filter((p) => !p.startsWith('auditLogs/') && !p.startsWith('classes/') && (p.split('/').some((s) => uids.includes(s)) || OWNER.some((k) => uids.includes(all[p][k])))));
for (const p of Object.keys(all)) if ([...mine].some((m) => p.startsWith(m + '/'))) mine.add(p);
const tell = (p) => { const d = all[p]; return `${p}  ${[d.title, d.name, d.displayName, d.className, d.subject, d.learnerName, d.mark, d.text].filter((x) => x !== undefined && x !== '').join(' | ').slice(0, 90)}`; };
console.log(`\nBELONGS TO THE ACCOUNT (${mine.size})`); [...mine].sort().forEach((p) => console.log(' ', tell(p)));
const named = Object.keys(all).filter((p) => !mine.has(p) && (has(all[p]) || words(JSON.stringify(all[p])).includes(words(person.name).split(' ')[1] || '~')) && has(all[p]));
console.log(`\nONLY MENTIONS IT (${named.length})`); const groups = {}; named.forEach((p) => (groups[p.replace(/\/[^/]+$/, '')] ||= []).push(p)); for (const [g, l] of Object.entries(groups)) { console.log(` ${g}: ${l.length}`); if (!g.startsWith('auditLogs')) l.slice(0, 12).forEach((p) => console.log('   ', tell(p), '<' + Object.keys(all[p]).filter((k) => has(all[p][k])).join(',') + '>')); }
/* In documents of others only the account is taken out: names in the class and with the learner, the number in the timetable. */
const NAMES = users.map(([, d]) => words(d.displayName)), out = (x, key = '') => typeof x === 'string' ? (uids.includes(x) ? '' : x) : Array.isArray(x) ? x.filter((v) => !(typeof v === 'string' && (uids.includes(v) || (/guardian/.test(key) && NAMES.includes(words(v)))))).map((v) => out(v)) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).filter(([k]) => !uids.includes(k)).map(([k, v]) => [k, k === 'classTeacherName' && uids.includes(x.classTeacherUid) ? '' : out(v, k)])) : x;
const typed = (v, old) => v === null || v === undefined ? { nullValue: null } : typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? (old && 'doubleValue' in old ? { doubleValue: v } : { integerValue: String(v) }) : Array.isArray(v) ? { arrayValue: { values: v.map((x) => typed(x)) } } : typeof v === 'object' ? { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typed(x)])) } } : { stringValue: v };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), edits = [];
for (const p of named.filter((x) => !x.startsWith('auditLogs/'))) for (const [k, v] of Object.entries(all[p])) { const now = out({ ...all[p] })[k]; if (!same(v, now)) edits.push([p, k, now]); }
/* The timetable stays on the staff page, by name. */
const table = [...mine].filter((p) => p.startsWith('teacherTimetables/') && own.some(([u]) => all[p].teacherUid === u.slice(6) || p.endsWith(u.slice(6)))); for (const p of table) edits.push([p, 'teacherUid', '']);
edits.push(['staffRoster/' + id, 'uid', '']);
const gone = [...mine].filter((p) => !p.startsWith('staffRoster/') && !table.includes(p)).sort();
console.log('\nWOULD CHANGE'); for (const [p, k, v] of edits) console.log(' ', p, k, '\n     from', JSON.stringify(all[p][k]).slice(0, 330), '\n     to  ', JSON.stringify(v).slice(0, 330));
for (const p of table) console.log('  timetable', JSON.stringify({ ...all[p], days: undefined }).slice(0, 300), JSON.stringify(all[p].days).slice(0, 500));
const logins = (await ask(`https://identitytoolkit.googleapis.com/v1/projects/${P}/accounts:query`, { returnUserInfo: true }).catch((e) => (console.log('  logins:', e.message), {}))).userInfo || []; console.log('  logins:', logins.length, '| without an account in the portal:', logins.filter((u) => !all['users/' + u.localId]).map((u) => u.localId.slice(0, 6)).join(', ') || 'none');
console.log('  learner records without an account:', Object.keys(all).filter((p) => /^learners\/[^/]+$/.test(p) && !all['users/' + p.slice(9)]).map(tell).join('; ') || 'none');
const rtdb = `https://${P}-default-rtdb.firebaseio.com/`, live = await ask(rtdb + '.json').catch((e) => (console.log('  live database:', e.message), {})), places = [];
(function look(x, at) { if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) { if (uids.some((u) => k.includes(u)) || (v && typeof v === 'object' && Object.values(v).some((y) => uids.includes(y)))) places.push(`${at}${k}`); else look(v, `${at}${k}/`); } })(live, ''); console.log('  live database:', Object.keys(live || {}).join(','), '->', places.join('  ') || 'nothing');
console.log(`\nWOULD DELETE ${gone.length} documents, ${places.length} live entries and ${uids.length} logins.`);
if (flag === '--remove') {
  if (+count !== gone.length || !uids.length) throw Error(`Stopped. Write --remove ${gone.length} to remove these.`);
  const esc = (k) => (/^[A-Za-z_][A-Za-z_0-9]*$/.test(k) ? k : '`' + k + '`'), name = (p) => `${ROOT}/${p}`, byDoc = {}; for (const [p, k, v] of edits) (byDoc[p] ||= {})[k] = v;
  await ask(`${API}projects/${P}/databases/(default)/documents:commit`, { writes: [
    ...gone.map((p) => ({ delete: name(p) })),
    ...Object.entries(byDoc).map(([p, d]) => ({ update: { name: name(p), fields: Object.fromEntries(Object.entries(d).map(([k, v]) => [k, typed(v)])) }, updateMask: { fieldPaths: Object.keys(d).map(esc) }, currentDocument: { exists: true } }))
  ] });
  for (const p of places) await ask(`${rtdb}${p}.json`, undefined, 'DELETE');
  for (const u of uids) await ask(`https://identitytoolkit.googleapis.com/v1/projects/${P}/accounts:delete`, { localId: u }).catch((e) => console.log('  login:', e.message));
  console.log('REMOVED. The copy from before is', copy);
}
