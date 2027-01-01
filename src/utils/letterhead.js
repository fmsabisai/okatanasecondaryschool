/**
 * The official letterhead of the school for everything that the portal prints itself.
 * Teacher Hub has the same letterhead in its own settings (editions/okatana/brand.json in the
 * teachers-hub repository); a change has to be made in both. The emblems and the letter type are
 * those in public/hub.
 */
export const LETTERHEAD = {
  above: ['Republic of Namibia', 'Ministry of Education and Innovation', 'Oshana Regional Council  ·  Oshakati Circuit'],
  name: 'OKATANA SECONDARY SCHOOL',
  motto: 'Striving Towards Success',
  contacts: ['Private Bag 5544, Oshakati', 'Tel: 065 221 310', 'WhatsApp: +264 81 124 2326', 'info@okatanass.com', 'www.okatanass.com'],
  note: 'All official correspondence should be addressed to the Principal'
};

const base = () => `${window.location.origin}${import.meta.env.BASE_URL || '/'}hub/`;
// Newer Chrome and Edge can print the contact line in the margin of every page.
const marginBoxes = () => Number((/Chrom(?:e|ium)\/(\d+)/.exec(navigator.userAgent) || [])[1] || 0) >= 131;

export function letterheadCss() {
  const face = (file, weight, style) => `@font-face{font-family:Letterhead;font-weight:${weight};font-style:${style};src:url(${base()}fonts/Montserrat-${file}.ttf)}`;
  const contacts = LETTERHEAD.contacts.join('     ');
  return `${face('Regular', 500, 'normal')}${face('Bold', 800, 'normal')}${face('Italic', 500, 'italic')}
  @page { size: A4; margin: 30pt 34pt ${marginBoxes() ? '56pt' : '30pt'};${
    marginBoxes()
      ? ` @bottom-center { content: "${contacts}" "\\A" "${LETTERHEAD.note}"; white-space: pre; width: 100%; text-align: center; vertical-align: top; margin-top: 8pt; padding-top: 4pt; border-top: 1.1pt solid #B8860B; font: 500 7pt/1.5 Letterhead, Montserrat, Arial, sans-serif; color: #1A1A1A; }`
      : ''
  } }
  .letterhead { font-family: Letterhead, Montserrat, Arial, sans-serif; font-weight: 500; line-height: 1.28; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .letterhead__top { display: flex; align-items: center; gap: 10pt; }
  .letterhead__top img { width: 58pt; height: 58pt; object-fit: contain; }
  .letterhead__top > div { flex: 1; text-align: center; font-size: 8pt; color: #333; }
  .letterhead__state { font-weight: 800; font-size: 7pt; letter-spacing: 1.6pt; text-transform: uppercase; }
  .letterhead__ministry { font-weight: 800; font-size: 8.8pt; color: #0B2545; }
  .letterhead__name { font-weight: 800; font-size: 14.5pt; letter-spacing: .5pt; margin-top: 2pt; color: #0B2545; }
  .letterhead__motto { font-style: italic; font-size: 8.2pt; color: #8A5A00; }
  .letterhead__rule { height: 5pt; margin: 5pt 0 12pt; border-top: 2.6pt solid #0B2545; border-bottom: 1.1pt solid #B8860B; }
  .letterfoot { margin-top: 24pt; padding-top: 4pt; border-top: 1.1pt solid #B8860B; text-align: center; font: 500 7pt/1.6 Letterhead, Montserrat, Arial, sans-serif; color: #1A1A1A; }
  .letterfoot span { margin: 0 7pt; white-space: nowrap; }
  ${marginBoxes() ? '@media print { .letterfoot { display: none; } }' : ''}`;
}

export function letterheadHtml() {
  const [state, ministry, office] = LETTERHEAD.above;
  return `<div class="letterhead"><div class="letterhead__top"><img src="${base()}img/council.png" alt="Oshana Regional Council"><div><div class="letterhead__state">${state}</div><div class="letterhead__ministry">${ministry}</div><div>${office}</div><div class="letterhead__name">${LETTERHEAD.name}</div><div class="letterhead__motto">“${LETTERHEAD.motto}”</div></div><img src="${base()}img/crest-letter.png" alt="School crest"></div><div class="letterhead__rule"></div></div>`;
}

export function letterfootHtml() {
  return `<div class="letterfoot">${LETTERHEAD.contacts.map((item) => `<span>${item}</span>`).join(' ')}<br>${LETTERHEAD.note}</div>`;
}
