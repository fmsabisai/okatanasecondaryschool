/* The assessment harvest sheet: every task, test and project that a teacher gives, and which of them feeds which letter of the record sheet.
   No page and no network in here.
   harvest = { items: [{ id, term, component, title, out, date, col, task? }] }
     term  1 to 3, or 0 for the examination and the marks of the year
     col   the column of the record sheet that it feeds, or '' when it is only for the class
     task  the id of a task of "Tasks & online grading" whose marks come in by themselves
   sheet   = { at, from: { columnId: { id, title, out } }, marks: { learnerId: { columnId: mark } } }   what was fed last */
import { layout } from './records.js'; import { build } from './record-view.js';
/** The record sheet as it is handed in: all columns, always with their letters. Nobody hides or removes one. */
export const fixed = plan => ({ ...plan, record: { ...layout(), ...plan.record, letters: true, hide: (plan.record?.hide || []).filter(h => h.startsWith('field:')) } });
/** The columns that take a mark, with the letter that stands above them. In sheets with one line for each term a letter comes back in every term. */
export function inputs(plan) {
  const seen = new Set(), out = [], sheet = build({ c: { subject: '', grade: '', name: '', learners: [] }, plan: fixed(plan) });
  for (const t of sheet.tables) for (const k of t.cols) for (const q of k.per || [k]) {
    if (!q || !['mark', 'exam'].includes(q.kind) || seen.has(q.id)) continue; seen.add(q.id);
    const same = out.filter(o => o.term === q.term && o.label === q.label && o.group === (q.group || '')).length;
    out.push({ id: q.id, letter: k.letter, term: q.term, group: q.group || '', label: q.label + (same ? ` ${same + 1}` : ''), component: q.item?.component || (q.kind === 'exam' ? 'Examination' : q.label), out: q.out, exam: q.kind === 'exam' });
  }
  const at = new Map(plan.items.map((i, n) => [i.id, n])); return out.sort((a, b) => (a.term || 9) - (b.term || 9) || (at.get(a.id) ?? 999) - (at.get(b.id) ?? 999));
}
/** The name of a column in words: "Listening: Task 1", but not "Topic test: Topic test 1". */
export const label = k => !k.group || k.label.toLowerCase().startsWith(k.group.toLowerCase().replace(/s$/, '')) ? k.label : `${k.group}: ${k.label}`;
/** The harvest sheet to start from: the assessments that NIED asks for, each on its own letter. */
export const startHarvest = plan => ({ items: inputs(plan).map(k => ({ id: k.id, term: k.term, component: k.component, title: label(k), out: k.out, date: plan.items.find(i => i.id === k.id)?.date || '', col: k.id })) });
/** What is stored, with every letter used once and only by an assessment of the same term. */
export function harvestOf(plan, stored) {
  if (!stored?.items) return startHarvest(plan); const cols = new Map(inputs(plan).map(k => [k.id, k.term])), used = new Set();
  return { ...stored, items: stored.items.map(i => { const ok = i.col && cols.get(i.col) === i.term && !used.has(i.col); if (ok) used.add(i.col); return { ...i, col: ok ? i.col : '' }; }) };
}
/** Gives a letter to an assessment. Returns the assessment that had it before. */
export function assign(harvest, id, col) { const old = col ? harvest.items.find(i => i.col === col && i.id !== id) : null; if (old) old.col = ''; harvest.items.find(i => i.id === id).col = col || ''; return old || null; }
/** A mark out of "from" as a mark out of "to". Only marks that have to be converted are rounded, to whole marks. */
export const convert = (m, from, to) => m === 'A' || from === to ? m : Math.floor(m / from * to + .5 + 1e-9);
/** The marks of the record sheet, taken from the assessments that have a letter. */
export function feed(plan, harvest, marks, learners) {
  const from = {}, out = {}; for (const l of learners) out[l.id] = {};
  for (const k of inputs(plan)) { const a = harvest.items.find(i => i.col === k.id && i.term === k.term); if (!a) continue; from[k.id] = { id: a.id, title: a.title, out: a.out }; for (const l of learners) { const m = marks?.[l.id]?.[a.id]; if (m !== undefined && m !== null) out[l.id][k.id] = convert(m, a.out, k.out); } }
  return { from, marks: out };
}
/** How many marks on the record sheet are not the same as in the harvest sheet now. */
export function behind(sheet, now, learners) {
  if (!sheet) return null; const ids = new Set([...Object.keys(sheet.from || {}), ...Object.keys(now.from)]); let n = 0;
  for (const l of learners) for (const k of ids) if ((sheet.marks[l.id]?.[k] ?? null) !== (now.marks[l.id]?.[k] ?? null)) n++;
  return n || ([...ids].some(k => sheet.from[k]?.id !== now.from[k]?.id) ? 1 : 0);
}
/** For the question before feeding: each letter, what it takes, and how many marks are there. */
export function overview(plan, harvest, marks, learners) { return inputs(plan).map(k => { const a = harvest.items.find(i => i.col === k.id) || null; return { ...k, from: a, n: a ? learners.filter(l => { const m = marks?.[l.id]?.[a.id]; return m !== undefined && m !== null; }).length : 0, of: learners.length }; }); }
export const KINDS = ['Topic task', 'Topic test', 'Practical task', 'Practical investigation', 'Project', 'Classwork', 'Homework', 'Quiz', 'Oral or listening', 'End-of-term test', 'Examination', 'Other'];
