/** The slips with the personal codes of the teachers: on paper to cut out, or as a message. */
import { escapeHtml, openPrintWindow } from './exportHelper.js';
import { letterfootHtml, letterheadCss, letterheadHtml } from './letterhead.js';
import { START_NAME } from '../services/usernames.js';
import { showCode } from '../services/staffAccounts.js';

const SITE = 'okatanasecondaryschool.web.app/portal';

export const slipMessage = (person, code) =>
  [
    `${person.name}, this is how you make your own account for the Okatana teachers' portal:`,
    `1. Open https://${SITE}`,
    `2. Sign in with the username ${START_NAME} and the default password from the principal's office.`,
    `3. Type your personal code: ${showCode(code)}`,
    'The code works once and is only for you. Please do not pass it on.'
  ].join('\n');

/** list: [{ person, code }] */
export function printSlips(list) {
  const slips = list
    .map(
      ({ person, code }) => `<article><h2>${escapeHtml(person.name)}</h2><p class="what">Your personal code</p><p class="code">${showCode(code)}</p>
      <ol><li>Open <b>${SITE}</b></li><li>Sign in with the username <b>${START_NAME}</b> and the default password that you were told.</li><li>Type this code. Check that you see your own name and photo, then choose your own username and password.</li></ol>
      <p class="keep">Works once. Only for you: do not pass it on.</p></article>`
    )
    .join('');
  openPrintWindow(
    'Personal codes of the teachers',
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Personal codes of the teachers</title><style>
    ${letterheadCss()}
    body { font-family: "Source Sans 3", "Segoe UI", Arial, sans-serif; color: #10294d; margin: 0; }
    h1 { font-size: 15pt; margin: 0 0 2pt; } .lead { font-size: 9.5pt; margin: 0 0 10pt; color: #333; }
    main { padding-right: 1.5pt; display: grid; grid-template-columns: 1fr 1fr; }
    article { break-inside: avoid; border: .7pt dashed #8a97ab; margin: 0 -.7pt -.7pt 0; padding: 10pt 12pt; }
    h2 { font-size: 12.5pt; margin: 0 0 5pt; } .what { font-size: 8.5pt; margin: 0; color: #333; }
    .code { font: 700 19pt/1.25 Consolas, "Courier New", monospace; letter-spacing: 1.5pt; margin: 0 0 5pt; }
    ol { margin: 0; padding-left: 13pt; font-size: 8.8pt; line-height: 1.35; } .keep { font-size: 8.5pt; font-weight: 700; margin: 5pt 0 0; }
    </style></head><body>${letterheadHtml()}<h1>Personal codes of the teachers</h1><p class="lead">Cut along the lines and give each teacher only their own slip. Keep this page locked away until then.</p><main>${slips}</main>${letterfootHtml()}
    <script>window.addEventListener('load', function () { (document.fonts ? document.fonts.ready : Promise.resolve()).then(function () { window.focus(); window.print(); }); });</script></body></html>`
  );
}
