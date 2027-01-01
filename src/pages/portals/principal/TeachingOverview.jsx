import React, { useEffect, useMemo, useState } from 'react';
import { Alert, EmptyState, Spinner, StatCard } from '../../../components/ui.jsx';
import { friendlyAuthError } from '../../../services/authService.js';
import { lms, gradeLabel } from '../../../services/lmsService.js';
import { DEPARTMENTS, isTeaching, rolesOf } from '../../../services/roles.js';
import { downloadCsv } from '../../../utils/exportHelper.js';

const STATE = { submitted: ['With the principal', 'tag--ochre'], approved: ['Approved', 'tag--ok'], returned: ['Sent back', 'tag--warn'] };

/** The terms that teachers sent in, with their averages. onOpen adds a button that opens the sheet. */
export function ResultsTable({ sheets: list, year, onOpen }) {
  const sheets = [...list].sort((a, b) => a.subject.localeCompare(b.subject) || Number(a.grade) - Number(b.grade) || String(a.className).localeCompare(String(b.className)) || a.term - b.term);
  return (
    <section className="card">
      <div className="section-head">
        <h2>Results by subject and class</h2>
        {sheets.length > 0 && (
          <button
            type="button"
            className="button button--ghost button--small"
            onClick={() =>
              downloadCsv(`Results_${year}`, [
                { label: 'Subject', key: 'subject' },
                { label: 'Grade', key: 'grade' },
                { label: 'Class', key: 'className' },
                { label: 'Term', key: 'term' },
                { label: 'Teacher', key: 'teacherName' },
                { label: 'Learners', value: (row) => (row.learners || []).length },
                { label: 'Average %', value: (row) => row.summary?.average ?? '' },
                { label: 'Highest %', value: (row) => row.summary?.high ?? '' },
                { label: 'Lowest %', value: (row) => row.summary?.low ?? '' },
                { label: 'Passed %', value: (row) => row.summary?.pass ?? '' },
                { label: 'State', value: (row) => STATE[row.state][0] }
              ], sheets)
            }
          >
            Export CSV
          </button>
        )}
      </div>
      {sheets.length === 0 ? (
        <EmptyState title="No results yet">They appear when teachers send the marks of a term to the principal.</EmptyState>
      ) : (
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Subject</th>
                <th>Class</th>
                <th>Term</th>
                <th>Average</th>
                <th>Highest</th>
                <th>Lowest</th>
                <th>Passed</th>
                <th>State</th>
                {onOpen && <th />}
              </tr>
            </thead>
            <tbody>
              {sheets.map((sheet) => (
                <tr key={sheet.id}>
                  <td>{sheet.subject}</td>
                  <td>
                    {sheet.className}
                    <small className="block muted">
                      {gradeLabel(Number(sheet.grade))} · {sheet.teacherName}
                    </small>
                  </td>
                  <td>{sheet.term}</td>
                  {['average', 'high', 'low', 'pass'].map((key) => (
                    <td key={key}>{sheet.summary ? `${sheet.summary[key]}%` : ''}</td>
                  ))}
                  <td>
                    <span className={`tag ${STATE[sheet.state][1]}`}>{STATE[sheet.state][0]}</span>
                  </td>
                  {onOpen && (
                    <td>
                      <button type="button" className="button button--ghost button--small" onClick={() => onOpen(sheet)}>
                        Open
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** What the teachers have prepared in Teacher Hub, and the results of the terms they sent in. */
export default function TeachingOverview({ users }) {
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const [department, setDepartment] = useState('');
  const [data, setData] = useState(null);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    let live = true;
    setData(null);
    setProblem('');
    lms.getTeachingOverview(year).then(
      (result) => live && setData(result),
      (error) => live && setProblem(friendlyAuthError(error))
    );
    return () => {
      live = false;
    };
  }, [year]);

  const teachers = useMemo(() => {
    if (!data) return [];
    const staff = users.filter((user) => isTeaching(user) || data.classes.some((item) => item.owner === user.uid));
    return staff
      .map((user) => ({ uid: user.uid, name: user.displayName, department: user.headOf?.[0] || user.department || '', classes: data.classes.filter((item) => item.owner === user.uid), ...(data.counts[user.uid] || { schemes: 0, activities: 0, assess: 0 }) }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [data, users]);

  if (problem) return <Alert tone="error">{problem}</Alert>;
  if (!data) return <Spinner label="Loading the overview" />;
  const sheets = data.sheets.filter((sheet) => !department || sheet.department === department);
  const classes = data.classes.filter((item) => !department || item.department === department);
  const shown = teachers.filter((teacher) => !department || teacher.department === department || teacher.classes.some((item) => item.department === department));
  const started = shown.filter((teacher) => teacher.classes.length);
  const heads = (name) => users.filter((user) => (user.headOf || []).includes(name) && !rolesOf(user).includes('disabled')).map((user) => user.displayName);

  return (
    <div className="stack">
      <div className="toolbar">
        <label className="inline-field">
          <span>Year</span>
          <select value={year} onChange={(event) => setYear(Number(event.target.value))}>
            {[thisYear + 1, thisYear, thisYear - 1].map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <label className="inline-field">
          <span>Department</span>
          <select value={department} onChange={(event) => setDepartment(event.target.value)}>
            <option value="">All departments</option>
            {DEPARTMENTS.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        {department && <span className="muted small">Head of department: {heads(department).join(', ') || 'no account yet'}</span>}
      </div>
      <div className="stat-grid">
        <StatCard label="Teachers working in Teacher Hub" value={`${started.length} of ${shown.length}`} />
        <StatCard label="Subject classes" value={classes.length} />
        <StatCard label="Terms approved" value={sheets.filter((sheet) => sheet.state === 'approved').length} />
        <StatCard label="Waiting for you" value={sheets.filter((sheet) => sheet.state === 'submitted').length} />
      </div>
      <section className="card">
        <div className="section-head">
          <h2>Preparation by teacher</h2>
        </div>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Teacher</th>
                <th>Subject classes</th>
                <th>Schemes of work</th>
                <th>Activities</th>
                <th>Assessment plans</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((teacher) => (
                <tr key={teacher.uid}>
                  <td>
                    {teacher.name}
                    <small className="block muted">{teacher.department || 'No department yet'}</small>
                  </td>
                  <td>{teacher.classes.map((item) => `${item.subject} ${item.name}`).join(', ') || <span className="muted">None yet</span>}</td>
                  <td>{teacher.schemes}</td>
                  <td>{teacher.activities}</td>
                  <td>{teacher.assess}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted small">The counts cover all years.</p>
      </section>
      <ResultsTable sheets={sheets} year={year} />
    </div>
  );
}
