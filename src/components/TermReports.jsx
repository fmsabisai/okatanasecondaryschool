import React, { useEffect, useMemo, useState } from 'react';
import { lms } from '../services/lmsService.js';
import { printReport } from '../utils/exportHelper.js';
import { EmptyState, Spinner, StatCard, SymbolPill } from './ui.jsx';

const markText = (row) => (row.mark === null || row.mark === undefined ? '' : row.mark === 'A' ? 'Absent' : `${row.mark}${row.out ? ` / ${row.out}` : ''}`);

/** The final results: the learner's own line of each record sheet that the principal received. */
export default function TermReports({ learner }) {
  const [reports, setReports] = useState(null);
  const [chosen, setChosen] = useState('');
  useEffect(() => {
    setReports(null);
    return lms.subscribeTermReports(learner.id, setReports, () => setReports([]));
  }, [learner.id]);

  const terms = useMemo(() => [...new Set((reports || []).map((report) => `${report.year}-${report.term}`))].sort().reverse(), [reports]);
  const active = terms.includes(chosen) ? chosen : terms[0] || '';
  if (reports === null) return <Spinner label="Loading the results" />;
  if (!reports.length) return <EmptyState title="No final results yet">They appear here at the end of the year, when the principal has received the record sheet of a subject. Until then, every single mark is under “Marks”.</EmptyState>;

  const [year, term] = active.split('-').map(Number);
  const list = reports.filter((report) => report.year === year && report.term === term);
  const marks = list.map((report) => report.percent).filter((value) => value !== null && value !== undefined);
  const average = marks.length ? Math.round(marks.reduce((total, value) => total + value, 0) / marks.length) : null;
  const final = list.some((report) => report.yearRows && report.yearRows.length);

  const print = () =>
    printReport({
      title: `Term ${term} report ${year}`,
      subtitle: `${learner.fullName}, class ${learner.className || ''}`,
      sections: [
        {
          heading: 'Summary',
          columns: [
            { label: 'Subject', key: 'subject' },
            { label: 'Teacher', key: 'teacherName' },
            { label: `Term ${term}`, value: (row) => (row.percent === null ? '' : `${row.percent}%`) },
            { label: 'Symbol', key: 'symbol' },
            ...(final ? [{ label: 'Promotion mark', value: (row) => (row.promotion === null || row.promotion === undefined ? '' : `${row.promotion}%`) }] : [])
          ],
          rows: list,
          note: average === null ? '' : `Average of the subjects: ${average}%`
        },
        ...list.map((report) => ({
          heading: report.subject,
          columns: [
            { label: 'Assessment', key: 'label' },
            { label: 'Mark', value: markText }
          ],
          rows: [...report.rows, ...(report.yearRows || [])]
        }))
      ]
    });

  return (
    <div className="stack">
      <div className="toolbar">
        <div className="segmented" role="group" aria-label="Term">
          {terms.map((item) => (
            <button key={item} type="button" aria-pressed={item === active} className={item === active ? 'is-active' : ''} onClick={() => setChosen(item)}>
              Term {item.split('-')[1]}, {item.split('-')[0]}
            </button>
          ))}
        </div>
        <button type="button" className="button button--ghost button--small" onClick={print}>
          Print / PDF
        </button>
      </div>
      <div className="stat-grid">
        <StatCard label="Average of the subjects" value={average === null ? '—' : `${average}%`} />
        <StatCard label="Subjects with results" value={list.length} />
      </div>
      {list.map((report) => (
        <details key={report.id} className="card term-report">
          <summary>
            <span>
              <strong>{report.subject}</strong>
              <small>{report.teacherName}</small>
            </span>
            <span className="nowrap">
              {report.percent === null ? '—' : `${report.percent}%`} <SymbolPill symbol={report.symbol} percentage={report.percent} />
            </span>
          </summary>
          <div className="table-scroll">
            <table className="data-table">
              <tbody>
                {report.rows.map((row, index) => (
                  <tr key={index} className={row.total ? 'term-report__total' : ''}>
                    <td>{row.label}</td>
                    <td className="nowrap">{markText(row) || <span className="muted">Not entered</span>}</td>
                  </tr>
                ))}
                {(report.yearRows || []).length > 0 && (
                  <tr>
                    <th colSpan={2}>Result of the year</th>
                  </tr>
                )}
                {(report.yearRows || []).map((row, index) => (
                  <tr key={`year-${index}`} className={row.total ? 'term-report__total' : ''}>
                    <td>{row.label}</td>
                    <td className="nowrap">{markText(row) || <span className="muted">Not entered</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      ))}
    </div>
  );
}
