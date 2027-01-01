/* Every function that a page calls on the data layer must exist there. A missing one is a blank page. */
import { test } from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path';
const files = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(path.join(d, f.name)) : /\.jsx?$/.test(f.name) ? [path.join(d, f.name)] : []));
const LAYER = { lms: ['src/services/lmsService.js', 'src/services/rest/restLmsRepository.js'], chat: ['src/services/chatService.js', 'src/services/rest/restChatRepository.js'], authRepository: ['src/services/authService.js', 'src/services/rest/restAuthRepository.js'] };
for (const [name, [main]] of Object.entries(LAYER)) test(`${name}: every call exists`, () => {
  const source = fs.readFileSync(main, 'utf8'), has = (f) => new RegExp(`^\\s{2,6}(async )?${f}\\s*(\\(|:)`, 'm').test(source), missing = {};
  for (const file of files('src')) { if (file.includes('/rest/')) continue; for (const [, f] of fs.readFileSync(file, 'utf8').matchAll(new RegExp(`\\b${name}\\.(\\w+)\\(`, 'g'))) if (!has(f)) (missing[f] ||= new Set()).add(path.basename(file)); }
  assert.deepEqual(Object.fromEntries(Object.entries(missing).map(([k, v]) => [k, [...v]])), {});
});
test('the hub frame never opens the portal inside itself', () => { const source = fs.readFileSync('src/components/HubFrame.jsx', 'utf8'); assert.doesNotMatch(source, /contentWindow\.location\.(replace|assign)\(\s*[`'"]#/); assert.match(source, /src=\{first\}/); });
