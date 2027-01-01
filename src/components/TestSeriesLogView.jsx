import React, { useEffect, useMemo, useRef, useState } from 'react';
import { lms, symbolForPercentage, TERMS, currentSchoolTerm } from '../services/lmsService.js';
import { exportTestSeriesLog, printTestSeriesLog, formatDate, formatDateTime, timeAgo } from '../utils/exportHelper.js';
import { EmptyState, Spinner, SymbolPill, StatCard } from './ui.jsx';

/**
 * A learner's live term-by-term test series log. Used by the learner and parent portals.
 * Marks appear here the moment the principal approves them (Firestore snapshot listener).
 */
export function useTestSeriesLog(learnerId) {
  const [entries, setEntries] = useState(null);
  useEffect(() => {
    if (!learnerId) return undefined;
    setEntries(null);
    return lms.subscribeTestSeriesLog(learnerId, setEntries, () => setEntries([]));
  }, [learnerId]);
  return entries;
}

function average(values) {
  const usable = values.filter((value) => value !== null && value !== undefined);
  if (!usable.length) return null;
  return Math.round((usable.reduce((total, value) => total + value, 0) / usable.length) * 10) / 10;
}

export default function TestSeriesLogView({ learnerId, learnerName, className, entries: providedEntries }) {
  const ownEntries = useTestSeriesLog(providedEntries ? null : learnerId);
  const entries = providedEntries || ownEntries;
  const years = useMemo(() => [...new Set((entries || []).map((entry) => entry.year))].sort((a, b) => b - a), [entries]);
  const [year, setYear] = useState(new Date().getFullYear());
  const [term, setTerm] = useState(currentSchoolTerm());
  const seen = useRef(null);
  const [freshIds, setFreshIds] = useState(new Set());

  useEffect(() => {
    if (years.length && !years.includes(year)) setYear(years[0]);
  }, [years.join('|')]);

  // Briefly highlight marks that arrive while the page is open.
  useEffect(() => {
    if (!entries) return undefined;
    const signature = new Map(entries.map((entry) => [entry.id, `${entry.mark}|${entry.absent}|${entry.feedback}`]));
    if (seen.current) {
      const changed = [...signature.entries()].filter(([id, value]) => seen.current.get(id) !== value).map(([id]) => id);
      if (changed.length) {
        setFreshIds(new Set(changed));
        const timer = window.setTimeout(() => setFreshIds(new Set()), 5000);
        seen.current = signature;
        return () => window.clearTimeout(timer);
      }
    }
    seen.current = signature;
    return undefined;
  }, [entries]);

  if (entries === null) return <Spinner label="Loading marks" />;
  if (entries.length === 0) {
    return <EmptyState title="No marks recorded yet">Marks appear here as soon as the principal has approved them.</EmptyState>;
  }

  const inTerm = entries.filter((entry) => Number(entry.year) === Number(year) && Number(entry.term) === Number(term));
  const bySubject = new Map();
  inTerm.forEach((entry) => {
    if (!bySubject.has(entry.subject)) bySubject.set(entry.subject, []);
    bySubject.get(entry.subject).push(entry);
  });
  const subjectRows = [...bySubject.entries()]
    .map(([subject, list]) => ({
      subject,
      list: list.sort((a, b) => (a.recordedAt || 0) - (b.recordedAt || 0)),
      average: average(list.filter((entry) => !entry.absent).map((entry) => entry.percentage))
    }))
    .sort((a, b) => a.subject.localeCompare(b.subject));
  const termAverage = average(subjectRows.map((row) => row.average));
  const latest = [...entries].sort((a, b) => (b.recordedAt || 0) - (a.recordedAt || 0))[0];

  return (
    <div className="stack">
      <div className="stat-grid">
        <StatCard label={`Term ${term} average`} value={termAverage !== null ? `${termAverage}%` : '—'} hint={termAverage !== null ? `Symbol ${symbolForPercentage(termAverage)}` : 'No marks this term'} />
        <StatCard label="Subjects with marks" value={subjectRows.length} />
        <StatCard label="Assessments this term" value={inTerm.length} />
        <StatCard label="Latest mark" value={latest ? (latest.absent ? 'ABS' : `${latest.mark}/${latest.maxMark}`) : '—'} hint={latest ? `${latest.subject} · ${timeAgo(latest.recordedAt)}` : ''} />
      </div>

      <div className="toolbar">
        <label className="inline-field">
          <span>Year</span>
          <select value={year} onChange={(event) => setYear(Number(event.target.value))}>
            {(years.length ? years : [new Date().getFullYear()]).map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
        <div className="segmented" role="tablist" aria-label="Term">
          {TERMS.map((item) => (
            <button key={item} type="button" role="tab" aria-selected={term === item} className={term === item ? 'is-active' : ''} onClick={() => setTerm(item)}>
              Term {item}
            </button>
          ))}
        </div>
        <button type="button" className="button button--ghost button--small" onClick={() => exportTestSeriesLog(learnerName, entries)}>
          Download CSV
        </button>
        <button type="button" className="button button--ghost button--small" onClick={() => printTestSeriesLog(learnerName, className, entries)}>
          Print / PDF
        </button>
      </div>

      {subjectRows.length === 0 ? (
        <p className="muted">No marks recorded for Term {term} {year}.</p>
      ) : (
        subjectRows.map((row) => (
          <section key={row.subject} className="card subject-log">
            <header className="subject-log__header">
              <h3>{row.subject}</h3>
              <span>
                {row.average !== null ? `${row.average}%` : '—'} <SymbolPill symbol={symbolForPercentage(row.average)} percentage={row.average} />
              </span>
            </header>
            <div className="table-scroll">
              <table className="data-table data-table--marks">
                <thead>
                  <tr>
                    <th>Assessment</th>
                    <th>Mark</th>
                    <th>%</th>
                    <th>Teacher feedback</th>
                    <th>Recorded</th>
                  </tr>
                </thead>
                <tbody>
                  {row.list.map((entry) => (
                    <tr key={entry.id} className={freshIds.has(entry.id) ? 'is-fresh' : ''}>
                      <td>
                        {entry.title}
                        <small className="block muted">
                          {entry.type} · {entry.teacherName}
                        </small>
                      </td>
                      <td className="nowrap">{entry.absent ? 'Absent' : `${entry.mark} / ${entry.maxMark}`}</td>
                      <td className="nowrap">
                        {entry.absent ? '—' : `${entry.percentage}%`} <SymbolPill symbol={entry.symbol} percentage={entry.absent ? null : entry.percentage} />
                      </td>
                      <td className={entry.feedback ? 'mark-note' : 'mark-note is-empty'}>{entry.feedback || <span className="muted">—</span>}</td>
                      <td className="nowrap small" title={formatDateTime(entry.recordedAt)}>
                        {formatDate(entry.recordedAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))
      )}
    </div>
  );
}

export function AttendanceSummary({ learnerId }) {
  const [records, setRecords] = useState(null);
  useEffect(() => {
    if (!learnerId) return undefined;
    return lms.subscribeAttendance(learnerId, setRecords, () => setRecords([]));
  }, [learnerId]);

  if (records === null) return <Spinner label="Loading attendance" />;
  if (records.length === 0) return <p className="muted">No attendance has been recorded yet.</p>;

  const termStartMonth = [0, 4, 8][currentSchoolTerm() - 1];
  const termStart = new Date(new Date().getFullYear(), termStartMonth, 1).toISOString().slice(0, 10);
  const thisTerm = records.filter((record) => record.date >= termStart);
  const present = thisTerm.filter((record) => record.status === 'present' || record.status === 'late').length;
  const rate = thisTerm.length ? Math.round((present / thisTerm.length) * 100) : null;

  return (
    <div className="stack">
      <div className="stat-grid">
        <StatCard label="Attendance this term" value={rate !== null ? `${rate}%` : '—'} tone={rate !== null && rate < 85 ? 'warn' : 'default'} />
        <StatCard label="Days absent" value={thisTerm.filter((record) => record.status === 'absent').length} />
        <StatCard label="Days late" value={thisTerm.filter((record) => record.status === 'late').length} />
        <StatCard label="Excused" value={thisTerm.filter((record) => record.status === 'excused').length} />
      </div>
      <ul className="attendance-strip" aria-label="Recent attendance">
        {records.slice(0, 30).map((record) => (
          <li key={record.id} className={`status--${record.status}`} title={`${formatDate(record.date)}: ${record.status}`}>
            <span>{new Date(record.date).getDate()}</span>
            <small>{record.status[0].toUpperCase()}</small>
          </li>
        ))}
      </ul>
      <p className="muted small">P present · A absent · L late · E excused. Most recent first.</p>
    </div>
  );
}
