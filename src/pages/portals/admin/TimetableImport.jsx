import React, { useEffect, useMemo, useState } from 'react';
import TimetableViewer from '../../../components/TimetableViewer.jsx';
import { Alert, ConfirmButton, EmptyState, ProgressBar, Spinner } from '../../../components/ui.jsx';
import { friendlyAuthError } from '../../../services/authService.js';
import { rolesOf } from '../../../services/roles.js';
import { lms, SUBJECTS } from '../../../services/lmsService.js';
import {
  DEFAULT_CODE_LEGEND,
  MAX_TIMETABLE_PDF_BYTES,
  applyLegend,
  buildClassTimetables,
  codesInUse,
  matchClassToken,
  parseTimetablePdf
} from '../../../services/timetableParser.js';
import { formatDateTime } from '../../../utils/exportHelper.js';

const STAFF_ROLES = ['teacher', 'hostel', 'principal', 'admin'];

function slug(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Imports the timetables exported as PDF from aSc Timetables.
 *
 *   1. The administrator chooses the PDF (for example "2nd Term Teachers.pdf").
 *   2. Every page is read on this device (services/timetableParser.js): the seven-day cycle,
 *      the periods and times, each lesson with its subject code, room and classes, double
 *      lessons included.
 *   3. The administrator checks three things:
 *        Teachers  each teacher timetable is linked to the teacher's portal account
 *        Classes   each class printed on the timetables (8A, 12, ...) is linked to a portal class
 *        Codes     each subject code (COMP.SC, OSH, IC, ...) has the right subject name
 *   4. Publish saves every teacher's timetable (shown in their Teacher portal) and builds the
 *      timetable of every class from them (shown to learners, parents and on the website).
 */
export default function TimetableImport({ classes, users, actor }) {
  const [file, setFile] = useState(null);
  const [reading, setReading] = useState(false);
  const [readProgress, setReadProgress] = useState(null);
  const [result, setResult] = useState(null);
  const [teacherLinks, setTeacherLinks] = useState({});
  const [included, setIncluded] = useState({});
  const [classMap, setClassMap] = useState({});
  const [classPageChoices, setClassPageChoices] = useState({});
  const [legend, setLegend] = useState(DEFAULT_CODE_LEGEND);
  const [savedLegend, setSavedLegend] = useState(null);
  const [preview, setPreview] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [publishProgress, setPublishProgress] = useState(null);
  const [problem, setProblem] = useState('');
  const [message, setMessage] = useState('');
  const [imports, setImports] = useState(null);

  useEffect(() => lms.subscribeTimetableImports(setImports, () => setImports([])), []);
  useEffect(
    () =>
      lms.subscribeTimetableCodes(
        (record) => setSavedLegend((record && record.codes) || {}),
        () => setSavedLegend({})
      ),
    []
  );
  useEffect(() => {
    if (savedLegend) setLegend({ ...DEFAULT_CODE_LEGEND, ...savedLegend });
  }, [savedLegend]);

  const staff = useMemo(
    () =>
      users
        .filter((user) => rolesOf(user).some((role) => STAFF_ROLES.includes(role)))
        .map((user) => ({ uid: user.uid, displayName: user.displayName || user.email, subjects: user.subjects || [] }))
        .sort((a, b) => String(a.displayName).localeCompare(String(b.displayName))),
    [users]
  );
  const staffById = useMemo(() => new Map(staff.map((person) => [person.uid, person])), [staff]);
  const classById = useMemo(() => new Map(classes.map((item) => [item.id, item])), [classes]);

  const reset = () => {
    setFile(null);
    setResult(null);
    setTeacherLinks({});
    setIncluded({});
    setClassMap({});
    setClassPageChoices({});
    setPreview('');
  };

  const readFile = async (chosen) => {
    setProblem('');
    setMessage('');
    setResult(null);
    if (!chosen) return;
    if (chosen.size > MAX_TIMETABLE_PDF_BYTES) {
      setProblem(`The PDF is ${(chosen.size / 1024 / 1024).toFixed(1)} MB. The largest file the portal accepts is 4 MB.`);
      return;
    }
    setFile(chosen);
    setReading(true);
    try {
      const parsed = await parseTimetablePdf(chosen, { classes, staff, legend }, setReadProgress);
      setResult(parsed);
      const links = {};
      const include = {};
      const pageChoices = {};
      parsed.timetables.forEach((timetable, index) => {
        include[index] = true;
        if (timetable.kind === 'teacher') links[index] = timetable.teacherUid || '';
        else pageChoices[index] = timetable.classId || '';
      });
      setTeacherLinks(links);
      setIncluded(include);
      setClassPageChoices(pageChoices);
      const tokens = [...new Set(parsed.timetables.flatMap((timetable) => timetable.classTokens || []))].sort();
      const map = {};
      tokens.forEach((token) => {
        const match = matchClassToken(token, classes);
        map[token] = match ? match.id : '';
      });
      setClassMap(map);
      const firstTeacher = parsed.timetables.findIndex((timetable) => timetable.kind === 'teacher');
      setPreview(firstTeacher >= 0 ? `teacher:${firstTeacher}` : parsed.timetables.length ? 'page:0' : '');
      if (parsed.timetables.length === 0) setProblem('No timetable could be read from this PDF. See the notes below.');
    } catch (error) {
      setProblem(error.message || 'The PDF could not be read.');
      setFile(null);
    } finally {
      setReading(false);
      setReadProgress(null);
    }
  };

  // Everything below is recalculated whenever the administrator changes a link, a class or a code.
  const timetables = useMemo(() => (result ? applyLegend(result.timetables, legend) : []), [result, legend]);
  const teacherEntries = timetables.map((timetable, index) => ({ timetable, index })).filter(({ timetable }) => timetable.kind === 'teacher');
  const classPageEntries = timetables.map((timetable, index) => ({ timetable, index })).filter(({ timetable }) => timetable.kind === 'class');
  const codes = useMemo(() => (result ? codesInUse(result.timetables) : []), [result]);
  const unknownCodes = codes.filter((entry) => !legend[entry.code]);
  const tokens = Object.keys(classMap).sort((a, b) => parseInt(a, 10) - parseInt(b, 10) || a.localeCompare(b));
  const unmappedTokens = tokens.filter((token) => !classMap[token]);

  const teacherTables = useMemo(
    () =>
      teacherEntries
        .filter(({ index }) => included[index])
        .map(({ timetable, index }) => {
          const person = staffById.get(teacherLinks[index]);
          return {
            ...timetable,
            teacherUid: person ? person.uid : '',
            displayName: person ? person.displayName : timetable.ownerName,
            teacherSubjects: person ? person.subjects : []
          };
        }),
    [teacherEntries, included, teacherLinks, staffById]
  );
  const derivedClassTimetables = useMemo(() => buildClassTimetables(teacherTables, classMap, classes), [teacherTables, classMap, classes]);
  const derivedClassIds = Object.keys(derivedClassTimetables).sort((a, b) => String((classById.get(a) || {}).name).localeCompare(String((classById.get(b) || {}).name), undefined, { numeric: true }));

  const duplicateTeacherLinks = useMemo(() => {
    const counts = {};
    teacherEntries.forEach(({ index }) => {
      if (included[index] && teacherLinks[index]) counts[teacherLinks[index]] = (counts[teacherLinks[index]] || 0) + 1;
    });
    return new Set(Object.keys(counts).filter((uid) => counts[uid] > 1));
  }, [teacherEntries, included, teacherLinks]);

  const previewTimetable = useMemo(() => {
    if (!preview) return null;
    const [kind, key] = preview.split(':');
    if (kind === 'teacher') {
      const timetable = timetables[Number(key)];
      return timetable ? { ...timetable, kind: 'teacher' } : null;
    }
    if (kind === 'class') return derivedClassTimetables[key] || null;
    if (kind === 'page') return timetables[Number(key)] || null;
    return null;
  }, [preview, timetables, derivedClassTimetables]);

  const publish = async () => {
    setProblem('');
    setMessage('');
    if (duplicateTeacherLinks.size) {
      setProblem('Two teacher timetables are linked to the same account. Correct the links first.');
      return;
    }
    const classTimetables = derivedClassIds.map((classId) => ({ ...derivedClassTimetables[classId] }));
    classPageEntries
      .filter(({ index }) => included[index] && classPageChoices[index])
      .forEach(({ timetable, index }) => {
        const classId = classPageChoices[index];
        if (classTimetables.some((item) => item.classId === classId)) return;
        classTimetables.push({
          classId,
          className: (classById.get(classId) || {}).name || timetable.className,
          dayOrder: timetable.dayOrder,
          periods: timetable.periods,
          days: timetable.days,
          pageNumber: timetable.pageNumber
        });
      });
    const teacherTimetables = teacherTables.map((table) => ({
      key: table.teacherUid || `name-${slug(table.ownerName)}`,
      teacherUid: table.teacherUid,
      teacherName: table.displayName,
      dayOrder: table.dayOrder,
      periods: table.periods,
      days: table.days,
      pageNumber: table.pageNumber
    }));
    const dayOrder = (teacherTables[0] || classTimetables[0] || {}).dayOrder || [];
    const customCodes = Object.fromEntries(Object.entries(legend).filter(([code, name]) => DEFAULT_CODE_LEGEND[code] !== name));
    setPublishing(true);
    try {
      await lms.importTimetables({ file, classTimetables, teacherTimetables, legend: customCodes, dayOrder, actor, onProgress: setPublishProgress });
      setMessage(
        `Published ${teacherTimetables.length} teacher timetable(s) and ${classTimetables.length} class timetable(s). Teachers see theirs under Timetables in the Teacher portal; learners, parents and the website show the class timetables now.`
      );
      reset();
    } catch (error) {
      setProblem(friendlyAuthError(error));
    } finally {
      setPublishing(false);
      setPublishProgress(null);
    }
  };

  const totalClasses = derivedClassIds.length + classPageEntries.filter(({ index }) => included[index] && classPageChoices[index]).length;
  const totalTeachers = teacherTables.length;

  return (
    <section className="card stack">
      <div>
        <h2>Import timetables from aSc (PDF)</h2>
        <p className="muted">
          In aSc Timetables, print the <strong>teachers' timetables</strong> to PDF (one teacher per page) and choose the file below. The portal reads every page
          on this device, builds each class's timetable from the teachers' timetables, and publishes nothing until you press <strong>Publish</strong>.
        </p>
      </div>

      <Alert tone="success" onDismiss={() => setMessage('')}>
        {message}
      </Alert>
      <Alert tone="error" onDismiss={() => setProblem('')}>
        {problem}
      </Alert>

      {!result && (
        <div className="button-row">
          <label className={`button ${reading ? 'is-disabled' : ''} file-button`}>
            {reading ? 'Reading the PDF…' : 'Choose timetable PDF'}
            <input
              type="file"
              accept="application/pdf,.pdf"
              disabled={reading}
              onChange={(event) => {
                const chosen = event.target.files[0];
                event.target.value = '';
                readFile(chosen);
              }}
            />
          </label>
          <span className="muted small">PDF, up to 4 MB.</span>
        </div>
      )}
      {reading && <ProgressBar value={readProgress} />}

      {result && (
        <div className="stack">
          <div className="section-head">
            <p>
              <strong>{file ? file.name : 'PDF'}</strong> · {result.pageCount} page(s) · {teacherEntries.length} teacher timetable(s)
              {classPageEntries.length ? ` · ${classPageEntries.length} class timetable(s)` : ''}
              {timetables[0] ? ` · ${timetables[0].dayOrder.length}-day cycle (${timetables[0].dayOrder[0]} to ${timetables[0].dayOrder[timetables[0].dayOrder.length - 1]})` : ''}
            </p>
            <button type="button" className="button button--ghost button--small" onClick={reset} disabled={publishing}>
              Choose another PDF
            </button>
          </div>

          {result.problems.length > 0 && (
            <Alert tone="warning">
              <ul className="plain-list">
                {result.problems.map((text) => (
                  <li key={text}>{text}</li>
                ))}
              </ul>
            </Alert>
          )}

          {teacherEntries.length > 0 && (
            <details className="import-step" open>
              <summary>
                <strong>1. Teachers</strong> · {teacherEntries.filter(({ index }) => teacherLinks[index]).length} of {teacherEntries.length} linked to a portal account
              </summary>
              <p className="muted small">
                A linked teacher sees their own timetable in the Teacher portal. Unlinked teachers still appear on the class timetables with the name printed on the PDF.
              </p>
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Use</th>
                      <th>Page</th>
                      <th>Printed name</th>
                      <th>Portal account</th>
                      <th>Lessons</th>
                      <th>Notes</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {teacherEntries.map(({ timetable, index }) => {
                      const duplicate = included[index] && duplicateTeacherLinks.has(teacherLinks[index]);
                      return (
                        <tr key={index} className={preview === `teacher:${index}` ? 'is-selected' : ''}>
                          <td>
                            <input
                              type="checkbox"
                              aria-label={`Publish ${timetable.ownerName}`}
                              checked={Boolean(included[index])}
                              onChange={(event) => setIncluded((current) => ({ ...current, [index]: event.target.checked }))}
                            />
                          </td>
                          <td>{timetable.pageNumber}</td>
                          <td>
                            <strong>{timetable.ownerName}</strong>
                          </td>
                          <td>
                            <select
                              value={teacherLinks[index] || ''}
                              aria-label={`Portal account for ${timetable.ownerName}`}
                              className={duplicate ? 'is-invalid' : ''}
                              onChange={(event) => setTeacherLinks((current) => ({ ...current, [index]: event.target.value }))}
                            >
                              <option value="">Not linked</option>
                              {staff.map((person) => (
                                <option key={person.uid} value={person.uid}>
                                  {person.displayName}
                                </option>
                              ))}
                            </select>
                            {duplicate && <small className="block field__error">Another page is linked to this account.</small>}
                          </td>
                          <td>{timetable.lessonCount}</td>
                          <td className="small">{timetable.warnings.length ? timetable.warnings.join(' ') : <span className="tag tag--ok">OK</span>}</td>
                          <td>
                            <button type="button" className="button button--ghost button--small" onClick={() => setPreview(`teacher:${index}`)}>
                              Preview
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </details>
          )}

          {tokens.length > 0 && (
            <details className="import-step" open={unmappedTokens.length > 0}>
              <summary>
                <strong>2. Classes</strong> · {tokens.length - unmappedTokens.length} of {tokens.length} linked
                {unmappedTokens.length ? ` · not linked: ${unmappedTokens.join(', ')}` : ''}
              </summary>
              <p className="muted small">
                Each class printed on the teacher timetables is linked to a class in the portal. "12" is the AS level group. A class left unlinked gets no timetable.
              </p>
              <div className="token-grid">
                {tokens.map((token) => (
                  <label key={token} className="inline-field">
                    <span>{token}</span>
                    <select value={classMap[token] || ''} onChange={(event) => setClassMap((current) => ({ ...current, [token]: event.target.value }))} className={classMap[token] ? '' : 'is-invalid'}>
                      <option value="">Not linked</option>
                      {classes.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            </details>
          )}

          {codes.length > 0 && (
            <details className="import-step" open={unknownCodes.length > 0}>
              <summary>
                <strong>3. Subject codes</strong> · {codes.length - unknownCodes.length} of {codes.length} known
                {unknownCodes.length ? ` · unknown: ${unknownCodes.map((entry) => entry.code).join(', ')}` : ''}
              </summary>
              <p className="muted small">
                The subject name for each code on the timetables. Correct any that are wrong and fill in unknown codes; your changes are remembered for the next import.
                A code left empty is shown exactly as printed.
              </p>
              <datalist id="subject-names">
                {SUBJECTS.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
              <div className="token-grid token-grid--wide">
                {codes.map((entry) => (
                  <label key={entry.code} className="inline-field">
                    <span>
                      {entry.code} <small className="muted">×{entry.count}</small>
                    </span>
                    <input
                      list="subject-names"
                      value={legend[entry.code] || ''}
                      placeholder="Subject name"
                      className={legend[entry.code] ? '' : 'is-invalid'}
                      onChange={(event) => {
                        const value = event.target.value;
                        setLegend((current) => {
                          const next = { ...current };
                          if (value.trim()) next[entry.code] = value;
                          else delete next[entry.code];
                          return next;
                        });
                      }}
                    />
                  </label>
                ))}
              </div>
            </details>
          )}

          {classPageEntries.length > 0 && (
            <details className="import-step" open>
              <summary>
                <strong>Class timetable pages</strong> · {classPageEntries.length}
              </summary>
              <ul className="plain-list">
                {classPageEntries.map(({ timetable, index }) => (
                  <li key={index} className="button-row">
                    <input
                      type="checkbox"
                      aria-label={`Publish page ${timetable.pageNumber}`}
                      checked={Boolean(included[index])}
                      onChange={(event) => setIncluded((current) => ({ ...current, [index]: event.target.checked }))}
                    />
                    <span>
                      Page {timetable.pageNumber}: {timetable.className || 'class not read'}
                    </span>
                    <select value={classPageChoices[index] || ''} onChange={(event) => setClassPageChoices((current) => ({ ...current, [index]: event.target.value }))}>
                      <option value="">Choose a class</option>
                      {classes.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                    <button type="button" className="button button--ghost button--small" onClick={() => setPreview(`page:${index}`)}>
                      Preview
                    </button>
                    {timetable.warnings.length > 0 && <small className="muted">{timetable.warnings.join(' ')}</small>}
                  </li>
                ))}
              </ul>
            </details>
          )}

          <div className="stack">
            <div className="toolbar">
              <h3>Preview</h3>
              <label className="inline-field">
                <span>Show</span>
                <select value={preview} onChange={(event) => setPreview(event.target.value)}>
                  {teacherEntries.length > 0 && (
                    <optgroup label="Teacher timetables">
                      {teacherEntries.map(({ timetable, index }) => (
                        <option key={index} value={`teacher:${index}`}>
                          {timetable.ownerName}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {derivedClassIds.length > 0 && (
                    <optgroup label="Class timetables built from them">
                      {derivedClassIds.map((classId) => (
                        <option key={classId} value={`class:${classId}`}>
                          {(classById.get(classId) || {}).name || classId}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {classPageEntries.length > 0 && (
                    <optgroup label="Class timetable pages">
                      {classPageEntries.map(({ timetable, index }) => (
                        <option key={index} value={`page:${index}`}>
                          Page {timetable.pageNumber}: {timetable.className || 'class'}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </label>
            </div>
            <p className="muted small">
              Press a lesson to see its details. In a class timetable, “options” are lessons several teachers give the class at the same time, such as an elective block.
            </p>
            {previewTimetable ? <TimetableViewer timetable={previewTimetable} /> : <p className="muted">Choose a timetable to preview.</p>}
          </div>

          <div className="stack">
            <ProgressBar value={publishProgress} />
            <div className="button-row">
              <ConfirmButton
                className="button"
                disabled={publishing || (totalTeachers === 0 && totalClasses === 0)}
                confirmText={`Replace ${totalTeachers} teacher and ${totalClasses} class timetable(s)?`}
                onConfirm={publish}
              >
                {publishing ? 'Publishing…' : `Publish ${totalTeachers} teacher and ${totalClasses} class timetable(s)`}
              </ConfirmButton>
              <span className="muted small">Publishing replaces the current timetable of each of these teachers and classes. Other classes are not changed.</span>
            </div>
          </div>
        </div>
      )}

      <div>
        <h3>Recent imports</h3>
        {imports === null ? (
          <Spinner label="Loading" />
        ) : imports.length === 0 ? (
          <EmptyState title="No PDF imports yet">Timetables imported from PDF are listed here.</EmptyState>
        ) : (
          <ul className="queue">
            {imports.map((item) => (
              <li key={item.id}>
                <div>
                  <strong>{item.fileName}</strong>
                  <small>
                    {(item.teacherNames || []).length ? `${item.teacherNames.length} teachers · ` : ''}
                    {(item.classNames || []).length} classes · {item.uploadedByName}
                    {item.complete === false ? ' · did not finish uploading' : ''}
                  </small>
                </div>
                <span className="muted small">{formatDateTime(item.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
