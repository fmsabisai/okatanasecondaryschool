/** The cards of the demo users: username, password and what to try. Two on a row, to cut out. */
import { escapeHtml, openPrintWindow } from './exportHelper.js';
import { letterfootHtml, letterheadCss, letterheadHtml } from './letterhead.js';
import { PEOPLE, personOf } from '../data/people.js';

export function printDemoCards({ list, code }) {
  const order = PEOPLE.map((person) => person.id);
  const cards = [...list]
    .sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role))
    .map((user) => {
      const role = personOf(user.role);
      return `<article style="--c:${role.color}"><header><b>${escapeHtml(role.name)}</b><span>${escapeHtml(role.place)}</span></header><h2>${escapeHtml(user.name)}</h2><p class="detail">${escapeHtml(user.detail || '')}</p>
      <dl><dt>Username</dt><dd>${escapeHtml(user.username)}</dd><dt>Password</dt><dd>${escapeHtml(user.password)}</dd>${user.role === 'starter' ? `<dt>Code</dt><dd>${escapeHtml(code)}</dd>` : ''}</dl><ol>${role.tries.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ol></article>`;
    })
    .join('');
  openPrintWindow(
    'Demo users',
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Demo users</title><style>${letterheadCss()}
    body{font-family:"Source Sans 3","Segoe UI",Arial,sans-serif;color:#10294d;margin:0}h1{font-size:16pt;margin:0 0 3pt}.lead{font-size:10pt;margin:0 0 10pt;color:#333}
    main{display:grid;grid-template-columns:1fr 1fr;gap:9pt}article{break-inside:avoid;border:.8pt solid #c9d3e2;border-radius:6pt;overflow:hidden;padding:0 11pt 8pt}
    header{margin:0 -11pt 7pt;padding:5pt 11pt;background:var(--c);color:#fff;display:flex;justify-content:space-between;font-size:9.5pt;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    h2{font-size:13pt;margin:0}.detail{font-size:9pt;margin:1pt 0 5pt;color:#444;min-height:11pt}dl{display:grid;grid-template-columns:auto 1fr;gap:1pt 9pt;margin:0 0 5pt;font-size:9.5pt}dt{color:#555}dd{margin:0;font:700 11pt Consolas,"Courier New",monospace}
    ol{margin:0;padding-left:13pt;font-size:9pt;line-height:1.35}</style></head><body>${letterheadHtml()}<h1>Demo users</h1>
    <p class="lead">Open <b>okatanasecondaryschool.web.app/portal</b>, press "Open the demo" and sign in with one of these users. All people and marks are invented. It works only while the demo mode is on.</p><main>${cards}</main>${letterfootHtml()}
    <script>window.addEventListener('load',function(){(document.fonts?document.fonts.ready:Promise.resolve()).then(function(){window.focus();window.print()})});</script></body></html>`
  );
}
