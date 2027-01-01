/* Copies the staff photos of okatanass.com to public/photos/staff before the website is built (data/staff-photos.json says whose photo is whose).
   A photo that okatanass.com no longer has is taken from the published website, so it does not disappear. A missing photo never stops the build. */
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), OUT = path.join(ROOT, 'public/photos/staff'), LIVE = 'https://okatanasecondaryschool.web.app/photos/staff/';
const { people } = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/staff-photos.json'), 'utf8')); fs.mkdirSync(OUT, { recursive: true });
const picture = async (url) => { const r = await fetch(url, { headers: { accept: 'image/jpeg' }, signal: AbortSignal.timeout(15000) }), b = Buffer.from(await r.arrayBuffer()); const ok = r.ok && ((b[0] === 0xff && b[1] === 0xd8) || b.subarray(1, 4).toString() === 'PNG' || b.subarray(8, 12).toString() === 'WEBP'); if (!ok) throw Error('not a picture'); return b; };
let have = 0; const missing = [];
await Promise.all(people.map(async ({ name, file, source }) => { const to = path.join(OUT, file); for (const url of [source, LIVE + file]) { try { fs.writeFileSync(to, await picture(url)); have++; return; } catch { /* the next place */ } } if (fs.existsSync(to)) have++; else missing.push(name); }));
console.log(`Staff photos: ${have} of ${people.length}${missing.length ? `. Missing: ${missing.join(', ')}` : ''}`);
