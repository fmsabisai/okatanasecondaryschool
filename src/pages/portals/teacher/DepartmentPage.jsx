import React, { useEffect, useState } from 'react';
import { Alert, EmptyState, Spinner, StatCard } from '../../../components/ui.jsx';
import { friendlyAuthError } from '../../../services/authService.js';
import { lms, gradeLabel } from '../../../services/lmsService.js';
import { departmentOf } from '../../../services/roles.js';
import { ResultsTable } from '../principal/TeachingOverview.jsx';

/** For a head of department: the teachers, subject classes and results of the department. Only to look at. */
export default function DepartmentPage({ departments, onOpenSheets }) {
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const [staff, setStaff] = useState([]);
  const [data, setData] = useState(null);
  const [problem, setProblem] = useState('');
  useEffect(() => lms.subscribeStaffProfiles(setStaff, () => setStaff([])), []);
  useEffect(() => {
    let live = true;
    setData(null);
    setProblem('');
    lms.getDepartmentOverview(departments, year).then(
      (result) => live && setData(result),
      (error) => live && setProblem(friendlyAuthError(error))
    );
    return () => {
      live = false;
    };
  }, [departments.join('|'), year]);

  if (problem) return <Alert tone="error">{problem}</Alert>;
  if (!data) return <Spinner label="Loading the department" />;
  const classesOf = (person) => data.classes.filter((item) => item.owner === person.uid);
  const teachers = staff
    .filter((person) => person.visible !== false || classesOf(person).length)
    .filter((person) => departments.includes(person.department) || (person.subjects || []).some((subject) => departments.includes(departmentOf(subject))) || classesOf(person).length)
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
  const count = (state) => data.sheets.filter((sheet) => sheet.state === state).length;

  return (
    <div className="stack">
      <div className="toolbar">
        <strong>{departments.join(', ')}</strong>
        <label className="inline-field">
          <span>Year</span>
          <select value={year} onChange={(event) => setYear(Number(event.target.value))}>
            {[thisYear + 1, thisYear, thisYear - 1].map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="stat-grid">
        <StatCard label="Teachers" value={teachers.length} />
        <StatCard label="Subject classes" value={data.classes.length} />
        <StatCard label="Record sheets with the principal" value={count('submitted')} />
        <StatCard label="Record sheets received" value={count('approved')} />
      </div>
      <section className="card">
        <div className="section-head">
          <h2>Teachers of the department</h2>
        </div>
        {teachers.length === 0 ? (
          <EmptyState title="Nobody yet">Teachers appear here when they have an account with a department or a subject of it.</EmptyState>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Teacher</th>
                  <th>Subjects</th>
                  <th>Subject classes in Teacher Hub</th>
                </tr>
              </thead>
              <tbody>
                {teachers.map((person) => (
                  <tr key={person.uid}>
                    <td>{person.displayName}</td>
                    <td>{(person.subjects || []).join(', ')}</td>
                    <td>{classesOf(person).map((item) => `${item.subject} ${item.name} (${gradeLabel(Number(item.grade))})`).join(', ') || <span className="muted">None yet</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <ResultsTable sheets={data.sheets} year={year} onOpen={(sheet) => onOpenSheets(sheet.id)} />
    </div>
  );
}
