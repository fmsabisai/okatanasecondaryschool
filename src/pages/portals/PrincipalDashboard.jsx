import React, { useEffect, useMemo, useRef, useState } from 'react';
import { asset } from '../../utils/asset.js';
import PortalShell, { usePortalSection } from '../../components/PortalShell.jsx';
import TimetableViewer from '../../components/TimetableViewer.jsx';
import { Alert, ConfirmButton, EmptyState, Field, Modal, ProgressBar, Spinner, StatCard, Tabs } from '../../components/ui.jsx';
import { useSession } from '../../context/SessionContext.jsx';
import { useSearchParams } from 'react-router-dom';
import HubFrame from '../../components/HubFrame.jsx';
import ChatPanel from '../../components/ChatPanel.jsx';
import MarksApproval, { waitingActivities } from './principal/MarksApproval.jsx';
import TeachingOverview from './principal/TeachingOverview.jsx';
import StaffAccounts from './principal/StaffAccounts.jsx';
import StaffRoom, { useStaffHandOver } from './principal/StaffRoom.jsx';
import DemoMode from './principal/DemoMode.jsx';
import { isDemo } from '../../services/firebase.js';
import AccountSecurity from '../../components/AccountSecurity.jsx';
import { staffAccounts } from '../../services/staffAccounts.js';
import { HostelForManagement } from './hostel/HostelDesk.jsx';
import { authRepository, friendlyAuthError, ROLE_LABELS, ROLES } from '../../services/authService.js';
import { rolesOf, rolesLabel, isTeaching, GENDERS } from '../../services/roles.js';
import AccountsManager, { AccountEditor } from './admin/AccountsManager.jsx';
import { LrcManager, BoardManager } from './admin/LrcBoardManagers.jsx';
import TimetableImport from './admin/TimetableImport.jsx';
import SchoolCycleSettings from './admin/SchoolCycleSettings.jsx';
import SubjectGroupsManager from './admin/SubjectGroupsManager.jsx';
import { generatePassword, parseCsv } from './admin/accountTools.js';
import { lms, SUBJECTS, KNOWLEDGE_CATEGORIES } from '../../services/lmsService.js';
import { loadKnowledgeBase } from '../../services/ragService.js';
import { downloadCsv, formatDateTime, timeAgo } from '../../utils/exportHelper.js';
import { GALLERY_CATEGORIES } from '../public/GalleryTour.jsx';
import MediaView from '../../components/MediaView.jsx';
import { isValidLink } from '../../utils/media.js';

const SECTIONS = [
  { id: 'overview', label: 'Overview' },
  { id: 'approvals', label: 'Approve marks', group: 'Teaching', only: 'principal' },
  { id: 'teaching', label: 'Teaching & results', group: 'Teaching', only: 'principal' },
  { id: 'hub', label: 'Assessment record sheets', group: 'Teaching' },
  { id: 'hostel', label: 'Hostel', group: 'Hostel' },
  { id: 'messages', label: 'Messages', group: 'Contact' },
  { id: 'audit', label: 'Audit log', group: 'School', only: 'principal' },
  { id: 'people', label: 'Staff members', group: 'School' },
  { id: 'staff', label: 'Teacher accounts', group: 'School' },
  { id: 'accounts', label: 'Accounts', group: 'School' },
  { id: 'classes', label: 'Classes & subjects', group: 'School' },
  { id: 'lrc', label: 'LRC', group: 'School' },
  { id: 'board', label: 'School board', group: 'School' },
  { id: 'notices', label: 'Announcements', group: 'School' },
  { id: 'timetables', label: 'Timetables', group: 'School' },
  { id: 'demo', label: 'Demo mode', group: 'Try it out', only: 'principal' },
  { id: 'content', label: 'Website content', group: 'Website' },
  { id: 'knowledge', label: 'Assistant knowledge', group: 'Website' },
  { id: 'signin', label: 'My password & username', group: 'Me' }
];

const NOTICE_CATEGORIES = ['General', 'Academic', 'Admissions', 'Examinations', 'Sports', 'Hostel', 'LRC', 'Events', 'Parents'];

const AUDIT_GROUPS = [
  { id: 'all', label: 'All events' },
  { id: 'grade', label: 'Grades' },
  { id: 'activity', label: 'Activities' },
  { id: 'notice', label: 'Announcements' },
  { id: 'attendance', label: 'Attendance' },
  { id: 'timetable', label: 'Timetables' },
  { id: 'account', label: 'Accounts & roles' },
  { id: 'guardian', label: 'Guardian links' },
  { id: 'staff', label: 'Staff profiles' },
  { id: 'knowledge', label: 'Knowledge base' },
  { id: 'class', label: 'Classes' },
  { id: 'lrc', label: 'LRC' },
  { id: 'board', label: 'School board' }
];

// ===========================================================================
// Overview
// ===========================================================================

function Overview({ users, learners, pending, audit, activities, showFeed }) {
  const teachers = users.filter(isTeaching);
  const parents = users.filter((user) => rolesOf(user).includes(ROLES.PARENT));
  const seenIds = useRef(new Set());
  const [freshIds, setFreshIds] = useState(new Set());

  useEffect(() => {
    const incoming = audit.filter((entry) => !seenIds.current.has(entry.id)).map((entry) => entry.id);
    if (seenIds.current.size > 0 && incoming.length) {
      setFreshIds(new Set(incoming));
      const timer = window.setTimeout(() => setFreshIds(new Set()), 4000);
      incoming.forEach((id) => seenIds.current.add(id));
      return () => window.clearTimeout(timer);
    }
    incoming.forEach((id) => seenIds.current.add(id));
    return undefined;
  }, [audit]);

  const pendingByTeacher = useMemo(() => {
    const groups = new Map();
    pending.forEach((submission) => {
      const current = groups.get(submission.teacherId) || { count: 0, oldest: Infinity, activities: new Set() };
      current.count += 1;
      current.oldest = Math.min(current.oldest, submission.submittedAt || Date.now());
      current.activities.add(submission.activityTitle);
      groups.set(submission.teacherId, current);
    });
    return teachers
      .map((teacher) => ({ teacher, ...(groups.get(teacher.uid) || { count: 0, oldest: null, activities: new Set() }) }))
      .sort((a, b) => b.count - a.count);
  }, [pending, teachers]);

  const activityByTeacher = useMemo(() => {
    const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const counts = new Map();
    audit.forEach((entry) => {
      if (entry.createdAt >= weekAgo && (entry.actorRoles || [entry.actorRole]).includes(ROLES.TEACHER)) {
        counts.set(entry.actorUid, (counts.get(entry.actorUid) || 0) + 1);
      }
    });
    return counts;
  }, [audit]);

  // Only teachers who have an account now. What a closed account did stays in the audit log.
  const teacherFeed = audit
    .filter((entry) => (entry.actorRoles || [entry.actorRole]).includes(ROLES.TEACHER) && teachers.some((user) => user.uid === entry.actorUid))
    .slice(0, 30);
  const activitiesThisWeek = activities.filter((activity) => activity.createdAt >= Date.now() - 7 * 24 * 60 * 60 * 1000).length;

  return (
    <div className="stack">
      <div className="stat-grid">
        <StatCard label="Teachers" value={teachers.length} />
        <StatCard label="Learners" value={learners.length} />
        <StatCard label="Parents linked" value={parents.length} />
        <StatCard label="Hostel staff" value={users.filter((user) => rolesOf(user).includes(ROLES.HOSTEL)).length} />
        <StatCard label="Awaiting grading" value={pending.length} tone={pending.length > 0 ? 'warn' : 'default'} hint="Online submissions not yet marked" />
        <StatCard label="Activities this week" value={activitiesThisWeek} />
      </div>

      <div className={showFeed ? 'split split--wide-left' : 'stack'}>
        {showFeed && (
        <section className="card">
          <div className="section-head">
            <h2>Teacher activity feed</h2>
            <span className="live-pill">
              <span className="live-dot" aria-hidden="true" /> Live
            </span>
          </div>
          {teacherFeed.length === 0 ? (
            <EmptyState title="No teacher activity yet">Grade entries, new activities and announcements appear here the moment they happen.</EmptyState>
          ) : (
            <ol className="feed">
              {teacherFeed.map((entry) => (
                <li key={entry.id} className={freshIds.has(entry.id) ? 'is-fresh' : ''}>
                  <span className={`feed__icon feed__icon--${entry.type.split('.')[0]}`} aria-hidden="true" />
                  <div>
                    <p>
                      <strong>{entry.actorName}</strong> {entry.summary}
                    </p>
                    <small title={formatDateTime(entry.createdAt)}>{timeAgo(entry.createdAt)}</small>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
        )}

        <section className="card">
          <h2>Pending grading by teacher</h2>
          {teachers.length === 0 ? (
            <p className="muted">No teacher accounts yet. Create them under Accounts.</p>
          ) : (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Teacher</th>
                    <th>To grade</th>
                    <th>Oldest</th>
                    <th>Actions (7 days)</th>
                  </tr>
                </thead>
                <tbody>
                  {pendingByTeacher.map((row) => (
                    <tr key={row.teacher.uid}>
                      <td>{row.teacher.displayName}</td>
                      <td>
                        <span className={`count-pill ${row.count > 10 ? 'count-pill--high' : row.count > 0 ? 'count-pill--mid' : ''}`}>{row.count}</span>
                      </td>
                      <td>{row.oldest && Number.isFinite(row.oldest) ? timeAgo(row.oldest) : '—'}</td>
                      <td>{activityByTeacher.get(row.teacher.uid) || 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

// ===========================================================================
// Audit log
// ===========================================================================

function AuditLog({ audit }) {
  const [group, setGroup] = useState('all');
  const [actor, setActor] = useState('all');
  const [search, setSearch] = useState('');

  const actors = useMemo(() => {
    const map = new Map();
    audit.forEach((entry) => map.set(entry.actorUid, entry.actorName));
    return [...map.entries()].sort((a, b) => String(a[1]).localeCompare(String(b[1])));
  }, [audit]);

  const filtered = audit.filter((entry) => {
    const matchesGroup = group === 'all' || entry.type.startsWith(`${group}.`);
    const matchesActor = actor === 'all' || entry.actorUid === actor;
    const matchesSearch = !search.trim() || `${entry.summary} ${entry.actorName}`.toLowerCase().includes(search.trim().toLowerCase());
    return matchesGroup && matchesActor && matchesSearch;
  });

  const exportCsv = () =>
    downloadCsv(`Okatana_audit_log_${new Date().toISOString().slice(0, 10)}`, [
      { label: 'Time', value: (row) => formatDateTime(row.createdAt) },
      { label: 'Event', key: 'type' },
      { label: 'By', key: 'actorName' },
      { label: 'Role', key: 'actorRole' },
      { label: 'Summary', key: 'summary' },
      { label: 'Details', value: (row) => JSON.stringify(row.details || {}) }
    ], filtered);

  return (
    <section className="card">
      <div className="toolbar">
        <label className="inline-field">
          <span>Event type</span>
          <select value={group} onChange={(event) => setGroup(event.target.value)}>
            {AUDIT_GROUPS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <label className="inline-field">
          <span>Person</span>
          <select value={actor} onChange={(event) => setActor(event.target.value)}>
            <option value="all">Everyone</option>
            {actors.map(([uid, name]) => (
              <option key={uid} value={uid}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className="inline-field inline-field--grow">
          <span className="sr-only">Search</span>
          <input type="search" placeholder="Search the audit log" value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>
        <button type="button" className="button button--ghost button--small" onClick={exportCsv} disabled={!filtered.length}>
          Export CSV
        </button>
      </div>
      <p className="muted small">The audit log is append-only: entries cannot be edited or deleted by anyone, including the principal. Showing the latest {audit.length} entries.</p>
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>When</th>
              <th>Who</th>
              <th>What happened</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((entry) => (
              <tr key={entry.id}>
                <td className="nowrap">{formatDateTime(entry.createdAt)}</td>
                <td>
                  {entry.actorName}
                  <small className="block muted">{ROLE_LABELS[entry.actorRole] || entry.actorRole}</small>
                </td>
                <td>
                  <span className="tag">{entry.type}</span> {entry.summary}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// ===========================================================================
// Accounts
// ===========================================================================

function normalizeGender(value) {
  const text = String(value || '').trim().toLowerCase();
  if (['f', 'female', 'girl', 'g'].includes(text)) return 'female';
  if (['m', 'male', 'boy', 'b'].includes(text)) return 'male';
  return '';
}

function BulkLearnerImport({ classes, actor }) {
  const [rows, setRows] = useState([]);
  const [problem, setProblem] = useState('');
  const [progress, setProgress] = useState(null);
  const [results, setResults] = useState([]);

  const onFile = async (event) => {
    setProblem('');
    setResults([]);
    const file = event.target.files[0];
    if (!file) return;
    const text = await file.text();
    const parsed = parseCsv(text);
    if (parsed.length < 2) {
      setProblem('The file has no learner rows.');
      return;
    }
    const header = parsed[0].map((cell) => cell.trim().toLowerCase());
    const column = (name) => header.indexOf(name);
    const required = ['fullname', 'email', 'class'];
    const missing = required.filter((name) => column(name) === -1);
    if (missing.length) {
      setProblem(`Missing column(s): ${missing.join(', ')}. The first row must be: fullName,email,class,gender,admissionNo,phone,boarder`);
      return;
    }
    const prepared = parsed.slice(1).map((cells, position) => {
      const className = (cells[column('class')] || '').trim();
      const matchedClass = classes.find((item) => item.name.toLowerCase() === className.toLowerCase() || item.id === className);
      return {
        line: position + 2,
        displayName: (cells[column('fullname')] || '').trim(),
        email: (cells[column('email')] || '').trim(),
        admissionNo: column('admissionno') >= 0 ? (cells[column('admissionno')] || '').trim() : '',
        phone: column('phone') >= 0 ? (cells[column('phone')] || '').trim() : '',
        gender: column('gender') >= 0 ? normalizeGender(cells[column('gender')]) : '',
        boarder: column('boarder') >= 0 ? /^(y|yes|true|1|boarder)$/i.test((cells[column('boarder')] || '').trim()) : false,
        className,
        classId: matchedClass ? matchedClass.id : '',
        grade: matchedClass ? matchedClass.grade : null,
        error: !matchedClass ? `Unknown class "${className}"` : ''
      };
    });
    setRows(prepared);
    event.target.value = '';
  };

  const runImport = async () => {
    const valid = rows.filter((row) => !row.error && row.displayName && row.email);
    const outcome = [];
    setProgress(0);
    for (let index = 0; index < valid.length; index += 1) {
      const row = valid[index];
      const password = generatePassword();
      try {
        await authRepository.provisionUser(
          { roles: [ROLES.LEARNER], displayName: row.displayName, email: row.email, phone: row.phone, password, classId: row.classId, className: row.className, grade: row.grade, admissionNo: row.admissionNo, gender: row.gender, boarder: row.boarder },
          actor
        );
        outcome.push({ ...row, password, status: 'Created' });
      } catch (error) {
        outcome.push({ ...row, password: '', status: friendlyAuthError(error) });
      }
      setProgress(Math.round(((index + 1) / valid.length) * 100));
    }
    setResults(outcome);
    setRows([]);
    setProgress(null);
  };

  const downloadResults = () =>
    downloadCsv('Okatana_learner_accounts', [
      { label: 'Full name', key: 'displayName' },
      { label: 'Email', key: 'email' },
      { label: 'Class', key: 'className' },
      { label: 'Admission no', key: 'admissionNo' },
      { label: 'Temporary password', key: 'password' },
      { label: 'Status', key: 'status' }
    ], results);

  return (
    <section className="card">
      <h2>Bulk import learners</h2>
      <p className="muted small">
        Upload a CSV file with the header <code>fullName,email,class,gender,admissionNo,phone,boarder</code> (gender F/M, boarder Yes/No). Class must match a class name such as “8A”. Each
        learner gets a generated temporary password; download the results file afterwards to hand them out. Store that file securely.
      </p>
      <Alert tone="error" onDismiss={() => setProblem('')}>
        {problem}
      </Alert>
      <input type="file" accept=".csv,text/csv" onChange={onFile} />
      {rows.length > 0 && (
        <>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Line</th>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Class</th>
                  <th>Check</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.line} className={row.error ? 'is-error' : ''}>
                    <td>{row.line}</td>
                    <td>{row.displayName}</td>
                    <td>{row.email}</td>
                    <td>{row.className}</td>
                    <td>{row.error || 'Ready'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button type="button" className="button" onClick={runImport} disabled={progress !== null}>
            Create {rows.filter((row) => !row.error).length} learner accounts
          </button>
        </>
      )}
      <ProgressBar value={progress} />
      {results.length > 0 && (
        <Alert tone="success">
          {results.filter((row) => row.status === 'Created').length} of {results.length} accounts created.{' '}
          <button type="button" className="link-button" onClick={downloadResults}>
            Download the results with temporary passwords
          </button>
        </Alert>
      )}
    </section>
  );
}

function GuardianLinks({ users, learners, actor }) {
  const parents = users.filter((user) => rolesOf(user).includes(ROLES.PARENT));
  const [parentUid, setParentUid] = useState('');
  const [learnerId, setLearnerId] = useState('');
  const [problem, setProblem] = useState('');
  const [message, setMessage] = useState('');

  const link = async () => {
    setProblem('');
    setMessage('');
    const parent = parents.find((item) => item.uid === parentUid);
    const learner = learners.find((item) => item.id === learnerId);
    if (!parent || !learner) return;
    try {
      await authRepository.linkParentToLearner(parent, learner, actor);
      setMessage(`${parent.displayName} can now follow ${learner.fullName}'s progress.`);
      setLearnerId('');
    } catch (error) {
      setProblem(friendlyAuthError(error));
    }
  };

  const unlink = async (parent, learner) => {
    try {
      await authRepository.unlinkParentFromLearner(parent, learner, actor);
    } catch (error) {
      setProblem(friendlyAuthError(error));
    }
  };

  const linked = learners.filter((learner) => (learner.guardianUids || []).length > 0);

  return (
    <section className="card">
      <h2>Parent–learner links</h2>
      <Alert tone="success" onDismiss={() => setMessage('')}>
        {message}
      </Alert>
      <Alert tone="error" onDismiss={() => setProblem('')}>
        {problem}
      </Alert>
      <div className="toolbar">
        <select value={parentUid} onChange={(event) => setParentUid(event.target.value)} aria-label="Parent">
          <option value="">Choose a parent</option>
          {parents.map((parent) => (
            <option key={parent.uid} value={parent.uid}>
              {parent.displayName} ({parent.email})
            </option>
          ))}
        </select>
        <select value={learnerId} onChange={(event) => setLearnerId(event.target.value)} aria-label="Learner">
          <option value="">Choose a learner</option>
          {learners.map((learner) => (
            <option key={learner.id} value={learner.id}>
              {learner.fullName} — {learner.className}
            </option>
          ))}
        </select>
        <button type="button" className="button button--small" onClick={link} disabled={!parentUid || !learnerId}>
          Link
        </button>
      </div>
      {linked.length === 0 ? (
        <p className="muted">No learners have linked guardians yet.</p>
      ) : (
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Learner</th>
                <th>Guardians</th>
              </tr>
            </thead>
            <tbody>
              {linked.map((learner) => (
                <tr key={learner.id}>
                  <td>
                    {learner.fullName} <small className="muted">{learner.className}</small>
                  </td>
                  <td>
                    {(learner.guardianUids || []).map((uid) => {
                      const parent = users.find((user) => user.uid === uid) || { uid, displayName: (learner.guardianNames || {})[uid] || uid };
                      return (
                        <span key={uid} className="tag tag--removable">
                          {parent.displayName}
                          <button type="button" aria-label={`Unlink ${parent.displayName}`} onClick={() => unlink(parent, learner)}>
                            ×
                          </button>
                        </span>
                      );
                    })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

// ===========================================================================
// Classes and learners
// ===========================================================================

function ClassesManager({ classes, users, learners, actor }) {
  const teachers = users.filter((user) => rolesOf(user).some((role) => [ROLES.TEACHER, ROLES.PRINCIPAL, ROLES.ADMIN].includes(role)));
  const [form, setForm] = useState({ name: '', grade: '8', classTeacherUid: '', room: '' });
  const [problem, setProblem] = useState('');
  const [filterClass, setFilterClass] = useState('all');

  const save = async (event) => {
    event.preventDefault();
    setProblem('');
    const teacher = teachers.find((item) => item.uid === form.classTeacherUid);
    try {
      await lms.saveClass(
        { id: form.id, name: form.name.trim(), grade: form.grade, classTeacherUid: form.classTeacherUid, classTeacherName: teacher ? teacher.displayName : '', room: form.room },
        actor
      );
      setForm({ name: '', grade: form.grade, classTeacherUid: '', room: '' });
    } catch (error) {
      setProblem(friendlyAuthError(error));
    }
  };

  const moveLearner = async (learner, classId) => {
    const target = classes.find((item) => item.id === classId);
    if (!target) return;
    try {
      await lms.saveLearner(learner.id, { classId, className: target.name, grade: target.grade, fullName: learner.fullName }, actor);
      await authRepository.updateUser(learner.id, { classId, className: target.name }, actor);
    } catch (error) {
      setProblem(friendlyAuthError(error));
    }
  };

  const countFor = (classId) => learners.filter((learner) => learner.classId === classId).length;
  const visibleLearners = learners.filter((learner) => filterClass === 'all' || learner.classId === filterClass);

  return (
    <div className="stack">
      <form className="card form-grid form-grid--four" onSubmit={save}>
        <h2 className="span-all">{form.id ? `Edit ${form.name}` : 'Add a class'}</h2>
        <Alert tone="error" onDismiss={() => setProblem('')}>
          {problem}
        </Alert>
        <Field label="Class name" hint="e.g. 8A, 10 Science, AS 1">
          <input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
        </Field>
        <Field label="Grade">
          <select value={form.grade} onChange={(event) => setForm({ ...form, grade: event.target.value })}>
            <option value="8">Grade 8</option>
            <option value="9">Grade 9</option>
            <option value="10">Grade 10</option>
            <option value="11">Grade 11</option>
            <option value="12">AS level</option>
          </select>
        </Field>
        <Field label="Class teacher">
          <select value={form.classTeacherUid} onChange={(event) => setForm({ ...form, classTeacherUid: event.target.value })}>
            <option value="">Not assigned</option>
            {teachers.map((teacher) => (
              <option key={teacher.uid} value={teacher.uid}>
                {teacher.displayName}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Home room">
          <input value={form.room} onChange={(event) => setForm({ ...form, room: event.target.value })} />
        </Field>
        <div className="span-all button-row">
          <button type="submit" className="button">
            {form.id ? 'Save changes' : 'Add class'}
          </button>
          {form.id && (
            <button type="button" className="button button--ghost" onClick={() => setForm({ name: '', grade: '8', classTeacherUid: '', room: '' })}>
              Cancel
            </button>
          )}
        </div>
      </form>

      <section className="card">
        <h2>Classes</h2>
        {classes.length === 0 ? (
          <p className="muted">No classes yet.</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Class</th>
                  <th>Grade</th>
                  <th>Class teacher</th>
                  <th>Room</th>
                  <th>Learners</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {classes.map((item) => (
                  <tr key={item.id}>
                    <td>{item.name}</td>
                    <td>{item.grade === 12 ? 'AS' : item.grade}</td>
                    <td>{item.classTeacherName || '—'}</td>
                    <td>{item.room || '—'}</td>
                    <td>{countFor(item.id)}</td>
                    <td className="nowrap">
                      <button
                        type="button"
                        className="button button--ghost button--small"
                        onClick={() => setForm({ id: item.id, name: item.name, grade: String(item.grade), classTeacherUid: item.classTeacherUid || '', room: item.room || '' })}
                      >
                        Edit
                      </button>
                      <ConfirmButton
                        className="button button--ghost button--small"
                        confirmText={countFor(item.id) ? 'Class has learners. Delete?' : 'Delete?'}
                        onConfirm={() => lms.deleteClass(item.id, actor).catch((error) => setProblem(friendlyAuthError(error)))}
                      >
                        Delete
                      </ConfirmButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card">
        <div className="section-head">
          <h2>Learners</h2>
          <label className="inline-field">
            <span>Class</span>
            <select value={filterClass} onChange={(event) => setFilterClass(event.target.value)}>
              <option value="all">All classes</option>
              {classes.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Admission no.</th>
                <th>Guardians</th>
                <th>Class</th>
              </tr>
            </thead>
            <tbody>
              {visibleLearners.map((learner) => (
                <tr key={learner.id}>
                  <td>{learner.fullName}</td>
                  <td>{learner.admissionNo || '—'}</td>
                  <td>{Object.values(learner.guardianNames || {}).join(', ') || '—'}</td>
                  <td>
                    <select value={learner.classId || ''} onChange={(event) => moveLearner(learner, event.target.value)} aria-label={`Class for ${learner.fullName}`}>
                      {classes.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button
          type="button"
          className="button button--ghost button--small"
          onClick={() =>
            downloadCsv('Okatana_learners', [
              { label: 'Full name', key: 'fullName' },
              { label: 'Email', key: 'email' },
              { label: 'Class', key: 'className' },
              { label: 'Admission no', key: 'admissionNo' },
              { label: 'Guardians', value: (row) => Object.values(row.guardianNames || {}).join('; ') }
            ], visibleLearners)
          }
        >
          Export CSV
        </button>
      </section>
    </div>
  );
}

// ===========================================================================
// Announcements
// ===========================================================================

function NoticesManager({ classes, actor }) {
  const [notices, setNotices] = useState(null);
  const [form, setForm] = useState({ title: '', body: '', category: 'General', audience: 'public', classId: '', pinned: false, ticker: true });
  const [problem, setProblem] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => lms.subscribeAllNotices(setNotices, () => setNotices([])), []);

  const submit = async (event) => {
    event.preventDefault();
    setProblem('');
    setMessage('');
    const selectedClass = classes.find((item) => item.id === form.classId);
    if (form.audience === 'class' && !selectedClass) {
      setProblem('Choose the class for this announcement.');
      return;
    }
    try {
      await lms.createNotice({ ...form, className: selectedClass ? selectedClass.name : '' }, actor);
      setMessage('Published. It is live on the website and in the portals now.');
      setForm({ ...form, title: '', body: '', pinned: false });
    } catch (error) {
      setProblem(friendlyAuthError(error));
    }
  };

  return (
    <div className="split split--wide-right">
      <form className="card form-grid" onSubmit={submit}>
        <h2>New announcement</h2>
        <Alert tone="success" onDismiss={() => setMessage('')}>
          {message}
        </Alert>
        <Alert tone="error" onDismiss={() => setProblem('')}>
          {problem}
        </Alert>
        <Field label="Title">
          <input required maxLength={140} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} />
        </Field>
        <Field label="Message">
          <textarea required rows={6} maxLength={4000} value={form.body} onChange={(event) => setForm({ ...form, body: event.target.value })} />
        </Field>
        <Field label="Category">
          <select value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>
            {NOTICE_CATEGORIES.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </Field>
        <Field label="Audience">
          <select value={form.audience} onChange={(event) => setForm({ ...form, audience: event.target.value })}>
            <option value="public">Everyone (public website)</option>
            <option value="class">One class (portal only)</option>
          </select>
        </Field>
        {form.audience === 'class' && (
          <Field label="Class">
            <select value={form.classId} onChange={(event) => setForm({ ...form, classId: event.target.value })}>
              <option value="">Choose a class</option>
              {classes.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <label className="checkbox">
          <input type="checkbox" checked={form.pinned} onChange={(event) => setForm({ ...form, pinned: event.target.checked })} />
          Pin to the top of the notice board
        </label>
        <label className="checkbox">
          <input type="checkbox" checked={form.ticker} onChange={(event) => setForm({ ...form, ticker: event.target.checked })} />
          Show in the homepage announcements ticker
        </label>
        <button type="submit" className="button">
          Publish
        </button>
      </form>

      <section className="card">
        <h2>Published announcements</h2>
        {notices === null ? (
          <Spinner label="Loading" />
        ) : notices.length === 0 ? (
          <p className="muted">Nothing published yet.</p>
        ) : (
          <ul className="notice-list notice-list--compact">
            {notices.map((notice) => (
              <li key={notice.id} className="notice-card">
                <div className="notice-card__meta">
                  <span className="tag">{notice.audience === 'class' ? notice.className : 'Public'}</span>
                  <span className="tag">{notice.category}</span>
                  {notice.pinned && <span className="tag tag--ochre">Pinned</span>}
                  <time>{timeAgo(notice.createdAt)}</time>
                </div>
                <h3>{notice.title}</h3>
                <p className="notice-card__body">{notice.body}</p>
                <p className="notice-card__author">
                  — {notice.authorName}
                  <ConfirmButton className="button button--ghost button--small" onConfirm={() => lms.deleteNotice(notice, actor)}>
                    Remove
                  </ConfirmButton>
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

// ===========================================================================
// Website content
// ===========================================================================

function HeroSlidesManager() {
  const [slides, setSlides] = useState([]);
  const [form, setForm] = useState({ kicker: '', title: '', text: '', ctaLabel: '', ctaLink: '', imageUrl: '', imageAlt: '', sortOrder: 1, active: true, theme: 'teal' });
  const [file, setFile] = useState(null);
  const [progress, setProgress] = useState(null);
  const [problem, setProblem] = useState('');

  useEffect(() => lms.subscribeHeroSlides(setSlides, () => setSlides([])), []);

  const save = async (event) => {
    event.preventDefault();
    setProblem('');
    try {
      let imageUrl = form.imageUrl;
      if (file) {
        const upload = await lms.uploadPublicMedia('hero', file, setProgress);
        imageUrl = upload.url;
      }
      await lms.saveHeroSlide({ ...form, imageUrl });
      setForm({ kicker: '', title: '', text: '', ctaLabel: '', ctaLink: '', imageUrl: '', imageAlt: '', sortOrder: slides.length + 2, active: true, theme: 'teal' });
      setFile(null);
      setProgress(null);
    } catch (error) {
      setProblem(friendlyAuthError(error));
      setProgress(null);
    }
  };

  return (
    <div className="split">
      <form className="card form-grid" onSubmit={save}>
        <h3>{form.id ? 'Edit slide' : 'Add a slide'}</h3>
        <p className="muted small">Until you add a slide, the homepage shows the built-in introduction slides.</p>
        <Alert tone="error" onDismiss={() => setProblem('')}>
          {problem}
        </Alert>
        <Field label="Small heading">
          <input value={form.kicker} onChange={(event) => setForm({ ...form, kicker: event.target.value })} />
        </Field>
        <Field label="Title">
          <input required value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} />
        </Field>
        <Field label="Text">
          <textarea rows={3} value={form.text} onChange={(event) => setForm({ ...form, text: event.target.value })} />
        </Field>
        <Field label="Photograph" hint="Landscape, at least 1600 px wide.">
          <input type="file" accept="image/*" onChange={(event) => setFile(event.target.files[0] || null)} />
        </Field>
        <Field label="Photo description (for screen readers)">
          <input value={form.imageAlt} onChange={(event) => setForm({ ...form, imageAlt: event.target.value })} />
        </Field>
        <div className="form-grid form-grid--two">
          <Field label="Button text">
            <input value={form.ctaLabel} onChange={(event) => setForm({ ...form, ctaLabel: event.target.value })} />
          </Field>
          <Field label="Button link" hint="e.g. /hostel">
            <input value={form.ctaLink} onChange={(event) => setForm({ ...form, ctaLink: event.target.value })} />
          </Field>
          <Field label="Order">
            <input type="number" min="0" value={form.sortOrder} onChange={(event) => setForm({ ...form, sortOrder: event.target.value })} />
          </Field>
          <Field label="Colour theme (no photo)">
            <select value={form.theme} onChange={(event) => setForm({ ...form, theme: event.target.value })}>
              <option value="teal">School blue</option>
              <option value="ochre">Crest gold</option>
              <option value="clay">Ribbon sky blue</option>
              <option value="night">Night</option>
            </select>
          </Field>
        </div>
        <ProgressBar value={progress} />
        <button type="submit" className="button">
          Save slide
        </button>
      </form>
      <section className="card">
        <h3>Slides</h3>
        {slides.length === 0 ? (
          <p className="muted">No custom slides.</p>
        ) : (
          <ul className="media-list">
            {slides.map((slide) => (
              <li key={slide.id}>
                {slide.imageUrl ? <img src={slide.imageUrl} alt="" /> : <span className={`swatch swatch--${slide.theme}`} />}
                <div>
                  <strong>{slide.title}</strong>
                  <small>Order {slide.sortOrder}</small>
                </div>
                <button type="button" className="button button--ghost button--small" onClick={() => setForm({ ...slide })}>
                  Edit
                </button>
                <ConfirmButton className="button button--ghost button--small" onConfirm={() => lms.deleteHeroSlide(slide.id)}>
                  Delete
                </ConfirmButton>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function GalleryManager() {
  const [items, setItems] = useState([]);
  const [category, setCategory] = useState('Campus');
  const [title, setTitle] = useState('');
  const [link, setLink] = useState('');
  const [linkType, setLinkType] = useState('video');
  const [progress, setProgress] = useState(null);
  const [problem, setProblem] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => lms.subscribeGallery(setItems, () => setItems([])), []);

  const uploadPhotos = async (event) => {
    const files = [...event.target.files];
    event.target.value = '';
    if (!files.length) return;
    setProblem('');
    setMessage('');
    let added = 0;
    try {
      for (let index = 0; index < files.length; index += 1) {
        const file = files[index];
        const result = await lms.uploadPublicMedia(category === 'Hostel' ? 'hostel' : 'gallery', file);
        await lms.addGalleryItem({
          title: title || file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '),
          category,
          type: 'image',
          url: result.url
        });
        added += 1;
        setProgress(Math.round(((index + 1) / files.length) * 100));
      }
      setMessage(`${added} photo(s) added to the gallery.`);
      setTitle('');
    } catch (error) {
      setProblem(`${added ? `${added} photo(s) added. ` : ''}${friendlyAuthError(error)}`);
    } finally {
      setProgress(null);
    }
  };

  const addLink = async (event) => {
    event.preventDefault();
    setProblem('');
    setMessage('');
    try {
      await lms.addGalleryItem({ title: title || (linkType === 'video' ? 'Video' : 'Photo'), category, type: linkType, url: link.trim() });
      setMessage('Link added to the gallery.');
      setLink('');
      setTitle('');
    } catch (error) {
      setProblem(friendlyAuthError(error));
    }
  };

  return (
    <section className="card">
      <h3>Gallery</h3>
      <p className="muted small">
        Photos are compressed automatically and saved free of charge with the website. For videos, upload them to YouTube (can be “Unlisted”) or
        Google Drive (sharing: “Anyone with the link”) and add the link.
      </p>
      <Alert tone="success" onDismiss={() => setMessage('')}>
        {message}
      </Alert>
      <Alert tone="error" onDismiss={() => setProblem('')}>
        {problem}
      </Alert>
      <div className="toolbar">
        <label className="inline-field">
          <span>Category</span>
          <select value={category} onChange={(event) => setCategory(event.target.value)}>
            {GALLERY_CATEGORIES.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <label className="inline-field inline-field--grow">
          <span>Title (optional)</span>
          <input value={title} onChange={(event) => setTitle(event.target.value)} />
        </label>
        <label className="button button--small file-button">
          Add photos
          <input type="file" accept="image/*" multiple onChange={uploadPhotos} />
        </label>
      </div>
      <form className="toolbar" onSubmit={addLink}>
        <label className="inline-field">
          <span>Link is a</span>
          <select value={linkType} onChange={(event) => setLinkType(event.target.value)}>
            <option value="video">Video</option>
            <option value="image">Photo</option>
          </select>
        </label>
        <label className="inline-field inline-field--grow">
          <span className="sr-only">YouTube or Google Drive link</span>
          <input type="url" required placeholder="Paste a YouTube or Google Drive link" value={link} onChange={(event) => setLink(event.target.value)} />
        </label>
        <button type="submit" className="button button--ghost button--small">
          Add link
        </button>
      </form>
      <ProgressBar value={progress} />
      <div className="thumb-grid">
        {items.map((item) => (
          <figure key={item.id}>
            <MediaView url={item.url} type={item.type} title={item.title} mode="thumb" />
            <figcaption>
              <span>{item.title}</span>
              <small>{item.category}</small>
              <ConfirmButton className="button button--ghost button--small" onConfirm={() => lms.deleteGalleryItem(item.id)}>
                Delete
              </ConfirmButton>
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}

export function LiveUpdatesManager({ actor }) {
  const [updates, setUpdates] = useState([]);
  const [eventName, setEventName] = useState('');
  const [text, setText] = useState('');
  const [file, setFile] = useState(null);
  const [videoLink, setVideoLink] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => lms.subscribeLiveUpdates(setUpdates, () => setUpdates([]), 30), []);

  const post = async (event) => {
    event.preventDefault();
    setBusy(true);
    setProblem('');
    try {
      let mediaUrl = videoLink.trim();
      if (mediaUrl && !isValidLink(mediaUrl)) {
        throw new Error('The video link must start with https:// (YouTube or Google Drive).');
      }
      if (file) {
        const result = await lms.uploadLiveUpdateMedia(file);
        mediaUrl = result.url;
      }
      await lms.postLiveUpdate({ eventName, text, mediaUrl }, actor);
      setText('');
      setFile(null);
      setVideoLink('');
    } catch (error) {
      setProblem(friendlyAuthError(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="split">
      <form className="card form-grid" onSubmit={post}>
        <h3>Broadcast a live update</h3>
        <p className="muted small">Updates appear instantly on the homepage and the Gallery page — ideal for sports days, prize-giving and results day.</p>
        <Alert tone="error" onDismiss={() => setProblem('')}>
          {problem}
        </Alert>
        <Field label="Event name" hint="e.g. Inter-house athletics">
          <input value={eventName} onChange={(event) => setEventName(event.target.value)} />
        </Field>
        <Field label="Update">
          <textarea required rows={3} maxLength={600} value={text} onChange={(event) => setText(event.target.value)} />
        </Field>
        <Field label="Photo (optional)">
          <input type="file" accept="image/*" onChange={(event) => setFile(event.target.files[0] || null)} />
        </Field>
        <Field label="…or a video link (optional)" hint="YouTube link, or a Google Drive video shared with “Anyone with the link”.">
          <input type="url" inputMode="url" placeholder="https://youtu.be/…" value={videoLink} onChange={(event) => setVideoLink(event.target.value)} disabled={Boolean(file)} />
        </Field>
        <button type="submit" className="button" disabled={busy}>
          {busy ? 'Posting…' : 'Post update'}
        </button>
      </form>
      <section className="card">
        <h3>Recent updates</h3>
        <ul className="media-list">
          {updates.map((update) => (
            <li key={update.id}>
              <div>
                <strong>{update.eventName || 'Update'}</strong>
                <small>
                  {update.text} · {timeAgo(update.createdAt)} · {update.authorName}
                </small>
              </div>
              {((actor.roles || []).some((held) => held === ROLES.PRINCIPAL || held === ROLES.ADMIN) || update.authorUid === actor.uid) && (
                <ConfirmButton className="button button--ghost button--small" onConfirm={() => lms.deleteLiveUpdate(update.id)}>
                  Delete
                </ConfirmButton>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function ContentManager({ actor }) {
  const [tab, setTab] = useState('hero');
  return (
    <div className="stack">
      <Tabs
        tabs={[
          { id: 'hero', label: 'Hero carousel' },
          { id: 'gallery', label: 'Gallery' },
          { id: 'live', label: 'Live updates' }
        ]}
        active={tab}
        onChange={setTab}
      />
      {tab === 'hero' && <HeroSlidesManager />}
      {tab === 'gallery' && <GalleryManager />}
      {tab === 'live' && <LiveUpdatesManager actor={actor} />}
    </div>
  );
}

// ===========================================================================
// Assistant knowledge
// ===========================================================================

function KnowledgeManager({ actor }) {
  const [entries, setEntries] = useState([]);
  const [bundled, setBundled] = useState([]);
  const blank = { category: 'hostel-routine', title: '', content: '', keywords: '', source: 'Okatana Secondary School office', published: true };
  const [form, setForm] = useState(blank);
  const [problem, setProblem] = useState('');
  const [message, setMessage] = useState('');
  const [preview, setPreview] = useState(null);

  useEffect(() => lms.subscribeKnowledgeEntries(setEntries, () => setEntries([])), []);
  useEffect(() => {
    fetch(asset('data/school_kb.json'))
      .then((response) => response.json())
      .then((data) => setBundled(data.entries || []))
      .catch(() => setBundled([]));
  }, []);

  const save = async (event) => {
    event.preventDefault();
    setProblem('');
    setMessage('');
    try {
      await lms.saveKnowledgeEntry(form, actor);
      setMessage('Saved. Visitors get the new information the next time they open the website.');
      setForm(blank);
      loadKnowledgeBase().catch(() => {});
    } catch (error) {
      setProblem(friendlyAuthError(error));
    }
  };

  return (
    <div className="stack">
      <Alert tone="info">
        The school assistant answers only from these entries. If a question is not covered, it gives the office contact details instead of guessing.
        Entries in the Hostel and Extra-Curricular categories also appear on those website pages. For a daily routine, write one line per item, for
        example “05:30 – Wake up”.
      </Alert>
      <div className="split">
        <form className="card form-grid" onSubmit={save}>
          <h3>{form.id ? 'Edit entry' : 'Add an entry'}</h3>
          <Alert tone="success" onDismiss={() => setMessage('')}>
            {message}
          </Alert>
          <Alert tone="error" onDismiss={() => setProblem('')}>
            {problem}
          </Alert>
          <Field label="Category">
            <select value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>
              {KNOWLEDGE_CATEGORIES.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Title">
            <input required value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} />
          </Field>
          <Field label="Verified information">
            <textarea required rows={8} value={form.content} onChange={(event) => setForm({ ...form, content: event.target.value })} />
          </Field>
          <Field label="Keywords" hint="Comma separated words people might use, e.g. fees, school fees, payment">
            <input value={Array.isArray(form.keywords) ? form.keywords.join(', ') : form.keywords} onChange={(event) => setForm({ ...form, keywords: event.target.value })} />
          </Field>
          <Field label="Source">
            <input value={form.source} onChange={(event) => setForm({ ...form, source: event.target.value })} />
          </Field>
          <label className="checkbox">
            <input type="checkbox" checked={form.published !== false} onChange={(event) => setForm({ ...form, published: event.target.checked })} />
            Published (visible to the assistant and website)
          </label>
          <div className="button-row">
            <button type="submit" className="button">
              Save entry
            </button>
            {form.id && (
              <button type="button" className="button button--ghost" onClick={() => setForm(blank)}>
                Cancel
              </button>
            )}
          </div>
        </form>

        <section className="card">
          <h3>School entries</h3>
          {entries.length === 0 ? (
            <p className="muted">No entries added yet.</p>
          ) : (
            <ul className="media-list">
              {entries.map((entry) => (
                <li key={entry.id}>
                  <div>
                    <strong>{entry.title}</strong>
                    <small>
                      {(KNOWLEDGE_CATEGORIES.find((category) => category.id === entry.category) || {}).label || entry.category}
                      {entry.published === false ? ' · Draft' : ''}
                    </small>
                  </div>
                  <button type="button" className="button button--ghost button--small" onClick={() => setForm({ ...entry })}>
                    Edit
                  </button>
                  <ConfirmButton className="button button--ghost button--small" onConfirm={() => lms.deleteKnowledgeEntry(entry, actor)}>
                    Delete
                  </ConfirmButton>
                </li>
              ))}
            </ul>
          )}
          <h3>Built-in entries</h3>
          <p className="muted small">These ship with the website in public/data/school_kb.json and are changed by editing that file and redeploying.</p>
          <ul className="media-list">
            {bundled.map((entry) => (
              <li key={entry.id}>
                <div>
                  <strong>{entry.title}</strong>
                  <small>{entry.source}</small>
                </div>
                <button type="button" className="button button--ghost button--small" onClick={() => setPreview(entry)}>
                  View
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <Modal open={Boolean(preview)} title={preview ? preview.title : ''} onClose={() => setPreview(null)}>
        {preview && (
          <>
            <p>{preview.content}</p>
            <p className="muted small">Source: {preview.source}</p>
          </>
        )}
      </Modal>
    </div>
  );
}

// ===========================================================================
// Page
// ===========================================================================

export default function PrincipalDashboard({ mode = 'principal' }) {
  const { actor } = useSession();
  const isPrincipalMode = mode === 'principal';
  const [section, setSection] = usePortalSection('overview');
  const [users, setUsers] = useState([]);
  const [learners, setLearners] = useState([]);
  const [classes, setClasses] = useState([]);
  const [pending, setPending] = useState([]);
  const [audit, setAudit] = useState([]);
  const [activities, setActivities] = useState([]);
  const [portfolios, setPortfolios] = useState([]);
  const [board, setBoard] = useState([]);
  const [managing, setManaging] = useState(null);
  const [loadError, setLoadError] = useState('');

  useEffect(() => authRepository.subscribeUsers(setUsers, (error) => setLoadError(friendlyAuthError(error))), []);
  useEffect(() => lms.subscribeAllLearners(setLearners), []);
  useEffect(() => lms.subscribeClasses(setClasses), []);
  useEffect(() => lms.subscribeAllPendingSubmissions(setPending), []);
  useEffect(() => (isPrincipalMode ? lms.subscribeAuditLogs(setAudit, undefined, 300) : undefined), [isPrincipalMode]);
  useEffect(() => lms.subscribeAllActivities(setActivities), []);
  useEffect(() => lms.subscribeLrcPortfolios(setPortfolios, () => setPortfolios([])), []);
  useEffect(() => lms.subscribeSchoolBoard(setBoard, () => setBoard([])), []);

  const [sheets, setSheets] = useState([]);
  useEffect(() => (isPrincipalMode ? lms.subscribeWaitingSheets(setSheets, () => setSheets([])) : undefined), [isPrincipalMode]);
  const [claims, setClaims] = useState([]);
  useEffect(() => staffAccounts.subscribeClaims(setClaims, () => setClaims([])), []);
  // Accounts that teachers made with their personal code: link them to the list and to their class.
  const settling = useRef(new Set());
  useEffect(() => {
    if (!classes.length) return;
    claims
      .filter((claim) => claim.code && !claim.settled && !settling.current.has(claim.uid))
      .forEach((claim) => {
        settling.current.add(claim.uid);
        staffAccounts.settle(claim, classes).catch((error) => console.warn('Could not link the new account:', error.message));
      });
  }, [claims, classes]);
  const draftsOfStaff = useStaffHandOver(users, actor, isPrincipalMode);
  const [staffTask, setStaffTask] = useState(null);
  const [params] = useSearchParams();
  const page = params.get('page') || '';

  const toApprove = sheets.length + waitingActivities(activities).length;
  const badges = { overview: pending.length, approvals: toApprove, people: draftsOfStaff, staff: claims.filter((claim) => !claim.code).length };
  const sections = SECTIONS.filter((item) => (isPrincipalMode || item.only !== 'principal') && !(isDemo && item.id === 'demo')).map((item) => (badges[item.id] ? { ...item, badge: badges[item.id] } : item));
  // The management can write to everybody with an account.
  const contacts = useMemo(
    () =>
      users
        .filter((user) => user.uid !== actor.uid && !rolesOf(user).some((role) => ['disabled', 'starter', 'pending'].includes(role)))
        .map((user) => ({ uid: user.uid, name: user.displayName || user.email, role: (user.roles || [user.role])[0], context: rolesLabel(user.roles || [user.role]) }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [users, actor.uid]
  );
  const managedUser = users.find((user) => user.uid === managing);

  return (
    <PortalShell title={isPrincipalMode ? "Principal's Hub" : 'School administration'} sections={sections} active={section} onSelect={setSection} bare={section === 'hub' || section === 'approvals'} wide={section === 'hub' || section === 'approvals'}>
      <Alert tone="error">{loadError}</Alert>
      {section === 'overview' && (
        <Overview users={users} learners={learners} pending={pending} audit={audit} activities={activities} showFeed={isPrincipalMode} />
      )}
      {section === 'approvals' && isPrincipalMode && <MarksApproval activities={activities} sheets={sheets} actor={actor} page={page} />}
      {section === 'teaching' && isPrincipalMode && <TeachingOverview users={users} />}
      {section === 'hub' && <HubFrame page={page || 'records'} title="Assessment record sheets" />}
      {section === 'hostel' && <HostelForManagement learners={learners} actor={actor} />}
      {section === 'messages' && (
        <ChatPanel me={{ uid: actor.uid, name: actor.displayName, role: isPrincipalMode ? 'principal' : 'admin' }} contacts={contacts} emptyHint="Choose a teacher, parent, learner or other staff member to write to." />
      )}
      {section === 'audit' && isPrincipalMode && <AuditLog audit={audit} />}
      {section === 'staff' && <StaffAccounts users={users} classes={classes} claims={claims} actor={actor} onManage={setManaging} onEdit={(id) => { setStaffTask({ edit: id }); setSection('people'); }} onAdd={() => { setStaffTask({ add: true }); setSection('people'); }} />}
      {section === 'people' && <StaffRoom users={users} classes={classes} board={board} actor={actor} task={staffTask} onTaskDone={() => setStaffTask(null)} />}
      {section === 'demo' && isPrincipalMode && !isDemo && <DemoMode actor={actor} />}
      {section === 'signin' && <AccountSecurity />}
      {section === 'accounts' && (
        <AccountsManager
          users={users}
          learners={learners}
          classes={classes}
          portfolios={portfolios}
          actor={actor}
          onManage={setManaging}
          extra={
            <>
              <BulkLearnerImport classes={classes} actor={actor} />
              <GuardianLinks users={users} learners={learners} actor={actor} />
            </>
          }
        />
      )}
      {section === 'classes' && (
        <div className="stack">
          <ClassesManager classes={classes} users={users} learners={learners} actor={actor} />
          <SubjectGroupsManager
            learners={learners}
            classes={classes}
            actor={actor}
            intro="Teachers set up the subject groups for their own subjects in the Teacher Hub. You can see and correct any subject group here: tick “Whole class” where every learner in a class takes the subject, or tick individual learners."
          />
        </div>
      )}
      {section === 'lrc' && <LrcManager learners={learners} portfolios={portfolios} actor={actor} onOpenAccount={setManaging} />}
      {section === 'board' && <BoardManager board={board} actor={actor} />}
      {section === 'notices' && <NoticesManager classes={classes} actor={actor} />}
      {section === 'timetables' && (
        <div className="stack">
          <SchoolCycleSettings actor={actor} />
          <TimetableImport classes={classes} users={users} actor={actor} />
          <section className="card">
            <h2>Class timetables</h2>
            <p className="muted small">Choose a class to see its timetable. Press Edit timetable to correct a lesson after an import or to build a timetable by hand.</p>
            <TimetableViewer allowClassPicker editable actor={actor} />
          </section>
        </div>
      )}
      {section === 'content' && <ContentManager actor={actor} />}
      {section === 'knowledge' && <KnowledgeManager actor={actor} />}
      {managedUser && (
        <AccountEditor
          key={managedUser.uid}
          user={managedUser}
          users={users}
          learners={learners}
          classes={classes}
          portfolios={portfolios}
          actor={actor}
          onClose={() => setManaging(null)}
        />
      )}
    </PortalShell>
  );
}
