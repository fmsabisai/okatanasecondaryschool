/* In Cloud Shell, in the folder of the website:  node scripts/teacher-data.mjs <id in the list of teachers>
   Saves a copy of the whole database in ~/okatana-copies and shows everything that belongs to the account of that teacher.
   Nothing is changed without --remove <number of documents it showed>. */
import { execSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const [id, flag, count] = process.argv.slice(2), P = 'okatanasecondaryschool', ROOT = `projects/${P}/databases/(default)/documents`, API = 'https://firestore.googleapis.com/v1/';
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
const users = Object.entries(all).filter(([p, d]) => /^users\/[^/]+$/.test(p) && (p === 'users/' + person.uid || d.rosterId === id || words(d.displayName) === words(person.name)));
console.log('LIST', JSON.stringify({ ...person, schoolEmail: person.schoolEmail ? 'yes' : 'no' }));
for (const [p, u] of users) console.log('ACCOUNT', p, JSON.stringify({ name: u.displayName, role: u.role, roles: u.roles, username: u.username, rosterId: u.rosterId, children: u.childUids || u.linkedLearners, last: u.lastLoginAt }));
const uids = users.map(([p]) => p.slice(6)), has = (x) => uids.some((u) => JSON.stringify(x).includes(u));
/* Documents of the account itself and of its teaching, with everything under them. Others only mention it. */
const OWNER = ['owner', 'teacherId', 'teacherUid', 'authorUid', 'createdByUid', 'createdBy', 'uid', 'by'];
const mine = new Set(Object.keys(all).filter((p) => !p.startsWith('auditLogs/') && !p.startsWith('classes/') && (p.split('/').some((s) => uids.includes(s)) || OWNER.some((k) => uids.includes(all[p][k])))));
for (const p of Object.keys(all)) if ([...mine].some((m) => p.startsWith(m + '/'))) mine.add(p);
const tell = (p) => { const d = all[p]; return `${p}  ${[d.title, d.name, d.displayName, d.className, d.subject, d.learnerName, d.mark, d.text].filter((x) => x !== undefined && x !== '').join(' | ').slice(0, 90)}`; };
console.log(`\nBELONGS TO THE ACCOUNT (${mine.size})`); [...mine].sort().forEach((p) => console.log(' ', tell(p)));
const named = Object.keys(all).filter((p) => !mine.has(p) && (has(all[p]) || words(JSON.stringify(all[p])).includes(words(person.name).split(' ')[1] || '~')) && has(all[p]));
console.log(`\nONLY MENTIONS IT (${named.length})`); const groups = {}; named.forEach((p) => (groups[p.replace(/\/[^/]+$/, '')] ||= []).push(p)); for (const [g, l] of Object.entries(groups)) { console.log(` ${g}: ${l.length}`); if (!g.startsWith('auditLogs')) l.slice(0, 12).forEach((p) => console.log('   ', tell(p), '<' + Object.keys(all[p]).filter((k) => has(all[p][k])).join(',') + '>')); }
if (flag) console.log('\nRemoving is not built yet.');
