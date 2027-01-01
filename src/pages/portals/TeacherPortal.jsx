import React, { useEffect, useMemo, useState } from 'react';
import PortalShell, { usePortalSection } from '../../components/PortalShell.jsx';
import TimetableViewer from '../../components/TimetableViewer.jsx';
import ChatPanel from '../../components/ChatPanel.jsx';
import { Alert, ConfirmButton, EmptyState, Field, ProgressBar, Spinner, StatCard, SymbolPill, Avatar } from '../../components/ui.jsx';
import { useSession } from '../../context/SessionContext.jsx';
import { authRepository, friendlyAuthError } from '../../services/authService.js';
import {
  lms,
  ACTIVITY_TYPES,
  ATTENDANCE_STATUSES,
  SUBJECTS,
  TERMS,
  currentSchoolTerm,
  percentageOf,
  symbolForPercentage,
  validateMark,
  gradeLabel,
  subjectGroupId,
  subjectGroupLabel
} from '../../services/lmsService.js';
import { downloadCsv, formatDate, formatDateTime, printReport, timeAgo, todayIso } from '../../utils/exportHelper.js';
import { LiveUpdatesManager } from './PrincipalDashboard.jsx';
import HubFrame from '../../components/HubFrame.jsx';
import { useStaffPhoto } from '../../services/staffPhotos.js';
import { staffDirectory } from '../../services/staffDirectory.js';
import { useSearchParams } from 'react-router-dom';
import SubmissionAttachments from '../../components/SubmissionAttachments.jsx';
import SubjectGroupsManager from './admin/SubjectGroupsManager.jsx';
import DepartmentPage from './teacher/DepartmentPage.jsx';
import AccountSecurity from '../../components/AccountSecurity.jsx';
import { matchClassToken } from '../../services/timetableParser.js';

const SECTIONS = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'hub:home', label: 'Planning overview', group: 'Teacher Hub' },
  { id: 'hub:classes', label: 'My subject classes', group: 'Teacher Hub' },
  { id: 'hub:activities', label: 'Activities & memorandums', group: 'Teacher Hub' },
  { id: 'hub:assessments', label: 'Assessment & marks', group: 'Teacher Hub' },
  { id: 'hub:records', label: 'Assessment record sheets', group: 'Teacher Hub' },
  { id: 'hub:syllabuses', label: 'Syllabuses', group: 'Teacher Hub' },
  { id: 'hub:settings', label: 'School year & signature', group: 'Teacher Hub' },
  { id: 'department', label: 'My department', group: 'Department', only: 'head' },
  { id: 'activities', label: 'Tasks & online grading', group: 'Class work' },
  { id: 'gradebook', label: 'Live gradebook', group: 'Class work' },
  { id: 'attendance', label: 'Attendance', group: 'Class work' },
  { id: 'subjects', label: 'Subject groups', group: 'Class work' },
  { id: 'timetable', label: 'Timetables', group: 'Class work' },
  { id: 'messages', label: 'Messages', group: 'Contact' },
  { id: 'notices', label: 'Class notices', group: 'Contact' },
  { id: 'live', label: 'Live updates', group: 'Contact' },
  { id: 'profile', label: 'My profile', group: 'Me' }
];

/** The menu item of each page of Teacher Hub: a single class belongs to My subject classes, and so on. */
const HUB_MENU = { class: 'classes', activity: 'activities', syllabus: 'syllabuses' };

// ===========================================================================
// Dashboard
// ===========================================================================

function TeacherDashboard({ activities, pending, classes, actor, onOpenActivity }) {
  const myClasses = classes.filter((item) => item.classTeacherUid === actor.uid);
  const upcoming = activities
    .filter((activity) => activity.dueDate && activity.dueDate > Date.now())
    .sort((a, b) => a.dueDate - b.dueDate)
    .slice(0, 6);

  return (
    <div className="stack">
      <div className="stat-grid">
        <StatCard label="To grade" value={pending.length} tone={pending.length ? 'warn' : 'default'} hint="Online submissions waiting for a mark" />
        <StatCard label="My activities" value={activities.length} />
        <StatCard label="Term" value={`Term ${currentSchoolTerm()}`} hint={String(new Date().getFullYear())} />
        <StatCard label="Class teacher of" value={myClasses.length ? myClasses.map((item) => item.name).join(', ') : '—'} />
      </div>
      <div className="split">
        <section className="card">
          <h2>Grading queue</h2>
          {pending.length === 0 ? (
            <p className="muted">Nothing waiting. New submissions appear here the moment learners hand them in.</p>
          ) : (
            <ul className="queue">
              {pending.map((submission) => (
                <li key={`${submission.activityId}-${submission.learnerUid}`}>
                  <div>
                    <strong>{submission.learnerName}</strong>
                    <small>
                      {submission.subject} · {submission.activityTitle} · {submission.className}
                      {submission.late ? ' · Late' : ''}
                    </small>
                  </div>
                  <span className="muted small">{timeAgo(submission.submittedAt)}</span>
                  <button type="button" className="button button--small" onClick={() => onOpenActivity(submission.activityId)}>
                    Grade
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card">
          <h2>Coming up</h2>
          {upcoming.length === 0 ? (
            <p className="muted">No activities with upcoming due dates.</p>
          ) : (
            <ul className="queue">
              {upcoming.map((activity) => (
                <li key={activity.id}>
                  <div>
                    <strong>{activity.title}</strong>
                    <small>
                      {activity.className} · {activity.subject} · {activity.type}
                    </small>
                  </div>
                  <span className="muted small">Due {formatDate(activity.dueDate)}</span>
                  <button type="button" className="button button--ghost button--small" onClick={() => onOpenActivity(activity.id)}>
                    Open
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

// ===========================================================================
// Activities
// ===========================================================================

function ActivityForm({ classes, subjects, actor, onCreated }) {
  const blank = {
    title: '',
    description: '',
    subject: subjects[0] || SUBJECTS[0],
    target: '',
    type: 'Test',
    term: currentSchoolTerm(),
    year: new Date().getFullYear(),
    maxMark: 50,
    dueDate: '',
    mode: 'manual',
    attachmentUrl: '',
    attachmentName: ''
  };
  const [form, setForm] = useState(blank);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [groupSize, setGroupSize] = useState(null);

  const grades = useMemo(() => [...new Set(classes.map((item) => Number(item.grade)).filter(Boolean))].sort((a, b) => a - b), [classes]);
  const [targetKind, targetValue] = String(form.target).split(':');
  const groupGradeChosen = targetKind === 'group' ? Number(targetValue) : null;

  // Live count of the learners in the chosen subject group, so the teacher sees who the activity will reach.
  useEffect(() => {
    if (!groupGradeChosen) {
      setGroupSize(null);
      return undefined;
    }
    setGroupSize(undefined);
    return lms.subscribeLearnersBySubject(subjectGroupId(groupGradeChosen, form.subject), (list) => setGroupSize(list.length), () => setGroupSize(null));
  }, [groupGradeChosen, form.subject]);

  const audienceHint = groupGradeChosen
    ? groupSize === undefined
      ? 'Counting learners…'
      : groupSize === 0
        ? `No learners are allocated ${subjectGroupLabel(groupGradeChosen, form.subject)} yet. Set it up under Subject groups.`
        : `${groupSize} learner(s) from any ${gradeLabel(groupGradeChosen)} class take ${form.subject}.`
    : 'Choose a subject group when only some learners take the subject, or learners from several classes are taught together.';

  const submit = async (event) => {
    event.preventDefault();
    setProblem('');
    const [targetKind, targetValue] = String(form.target).split(':');
    const selectedClass = targetKind === 'class' ? classes.find((item) => item.id === targetValue) : null;
    const groupGrade = targetKind === 'group' ? Number(targetValue) : null;
    if (!selectedClass && !groupGrade) {
      setProblem('Choose who receives the activity: a class or a subject group.');
      return;
    }
    if (!(Number(form.maxMark) > 0)) {
      setProblem('The maximum mark must be more than zero.');
      return;
    }
    setBusy(true);
    try {
      const { target, ...fields } = form;
      const id = await lms.createActivity(
        {
          ...fields,
          audience: groupGrade ? 'subject' : 'class',
          grade: groupGrade || (selectedClass && selectedClass.grade) || null,
          classId: selectedClass ? selectedClass.id : '',
          className: selectedClass ? selectedClass.name : subjectGroupLabel(groupGrade, form.subject),
          dueDate: form.dueDate ? new Date(`${form.dueDate}T23:59:00`).getTime() : null
        },
        actor
      );
      setForm({ ...blank, subject: form.subject, target: form.target, type: form.type, term: form.term });
      onCreated(id);
    } catch (error) {
      setProblem(friendlyAuthError(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="card form-grid form-grid--four" onSubmit={submit}>
      <h2 className="span-all">Create an activity</h2>
      <Alert tone="error" onDismiss={() => setProblem('')}>
        {problem}
      </Alert>
      <Field label="Title" className="span-two">
        <input required maxLength={120} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="e.g. Test 1: Algebra" />
      </Field>
      <Field label="Type">
        <select value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })}>
          {ACTIVITY_TYPES.map((type) => (
            <option key={type}>{type}</option>
          ))}
        </select>
      </Field>
      <Field label="Out of">
        <input type="number" min="1" step="0.5" required value={form.maxMark} onChange={(event) => setForm({ ...form, maxMark: event.target.value })} />
      </Field>
      <Field label="Subject">
        <select value={form.subject} onChange={(event) => setForm({ ...form, subject: event.target.value })}>
          {(subjects.length ? subjects : SUBJECTS).map((subject) => (
            <option key={subject}>{subject}</option>
          ))}
        </select>
      </Field>
      <Field label="Who receives it?" hint={audienceHint}>
        <select required value={form.target} onChange={(event) => setForm({ ...form, target: event.target.value })}>
          <option value="">Choose a class or subject group</option>
          <optgroup label="Whole class (everyone in the class)">
            {classes.map((item) => (
              <option key={item.id} value={`class:${item.id}`}>
                {item.name}
              </option>
            ))}
          </optgroup>
          <optgroup label={`Subject group (only learners allocated ${form.subject})`}>
            {grades.map((grade) => (
              <option key={grade} value={`group:${grade}`}>
                {subjectGroupLabel(grade, form.subject)}
              </option>
            ))}
          </optgroup>
        </select>
      </Field>
      <Field label="Term">
        <select value={form.term} onChange={(event) => setForm({ ...form, term: Number(event.target.value) })}>
          {TERMS.map((term) => (
            <option key={term} value={term}>
              Term {term}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Year">
        <input type="number" min="2020" max="2100" value={form.year} onChange={(event) => setForm({ ...form, year: Number(event.target.value) })} />
      </Field>
      <Field label="How are marks captured?">
        <select value={form.mode} onChange={(event) => setForm({ ...form, mode: event.target.value })}>
          <option value="manual">Manual entry (written in class)</option>
          <option value="online">Online submission by learners</option>
        </select>
      </Field>
      <Field label={form.mode === 'online' ? 'Due date' : 'Date written (optional)'}>
        <input type="date" required={form.mode === 'online'} value={form.dueDate} onChange={(event) => setForm({ ...form, dueDate: event.target.value })} />
      </Field>
      <Field
        label="Worksheet link (optional)"
        hint="Upload the file to Google Drive, set sharing to “Anyone with the link”, and paste the link here."
        className="span-two"
      >
        <input
          type="url"
          inputMode="url"
          placeholder="https://drive.google.com/file/d/…"
          value={form.attachmentUrl}
          onChange={(event) => setForm({ ...form, attachmentUrl: event.target.value })}
        />
      </Field>
      <Field label="Link label" hint="e.g. Question paper, Rubric" className="span-two">
        <input value={form.attachmentName} maxLength={80} onChange={(event) => setForm({ ...form, attachmentName: event.target.value })} />
      </Field>
      <Field label="Instructions for learners" className="span-all">
        <textarea rows={3} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />
      </Field>
      <div className="span-all">
        <button type="submit" className="button" disabled={busy}>
          {busy ? 'Creating…' : 'Create activity'}
        </button>
      </div>
    </form>
  );
}

function ActivityGrading({ activity, actor, onClose }) {
  const [learners, setLearners] = useState(null);
  const [grades, setGrades] = useState({});
  const [submissions, setSubmissions] = useState({});
  const [drafts, setDrafts] = useState({});
  const [saving, setSaving] = useState({});
  const [rowErrors, setRowErrors] = useState({});
  const [problem, setProblem] = useState('');
  const [message, setMessage] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);

  useEffect(() => lms.subscribeLearnersForActivity(activity, setLearners, () => setLearners([])), [activity.id, activity.classId, activity.subjectId]);
  const isGroup = activity.audience === 'subject';
  useEffect(
    () =>
      lms.subscribeActivityGrades(activity.id, (list) => {
        const map = {};
        list.forEach((grade) => {
          map[grade.id] = grade;
        });
        setGrades(map);
      }),
    [activity.id]
  );
  useEffect(() => {
    if (activity.mode !== 'online') return undefined;
    return lms.subscribeActivitySubmissions(activity.id, (list) => {
      const map = {};
      list.forEach((submission) => {
        map[submission.id] = submission;
      });
      setSubmissions(map);
    });
  }, [activity.id, activity.mode]);

  // The principal approves the own marks by saving them.
  const own = actor.roles.includes('principal');
  const rowValue = (learnerId) => {
    const grade = grades[learnerId];
    const draft = drafts[learnerId];
    return {
      mark: draft && draft.mark !== undefined ? draft.mark : grade && grade.mark !== null && grade.mark !== undefined ? String(grade.mark) : '',
      absent: draft && draft.absent !== undefined ? draft.absent : Boolean(grade && grade.absent),
      feedback: draft && draft.feedback !== undefined ? draft.feedback : (grade && grade.feedback) || ''
    };
  };

  const isDirty = (learnerId) => {
    const draft = drafts[learnerId];
    if (!draft) return false;
    const grade = grades[learnerId];
    const value = rowValue(learnerId);
    if (!grade) return value.absent || value.mark !== '' || value.feedback !== '';
    return (
      value.absent !== Boolean(grade.absent) ||
      (!value.absent && Number(value.mark) !== Number(grade.mark)) ||
      value.feedback !== (grade.feedback || '')
    );
  };

  const updateDraft = (learnerId, changes) => {
    setDrafts((current) => ({ ...current, [learnerId]: { ...rowValue(learnerId), ...current[learnerId], ...changes } }));
    setRowErrors((current) => ({ ...current, [learnerId]: '' }));
  };

  const saveRow = async (learner) => {
    const value = rowValue(learner.id);
    const problemText = value.absent ? null : validateMark(value.mark, activity.maxMark);
    if (problemText) {
      setRowErrors((current) => ({ ...current, [learner.id]: problemText }));
      return;
    }
    setSaving((current) => ({ ...current, [learner.id]: true }));
    try {
      await lms.recordGrade({
        activity,
        learner: { uid: learner.id, fullName: learner.fullName },
        mark: value.mark,
        absent: value.absent,
        feedback: value.feedback,
        actor
      });
      setDrafts((current) => {
        const next = { ...current };
        delete next[learner.id];
        return next;
      });
    } catch (error) {
      setRowErrors((current) => ({ ...current, [learner.id]: friendlyAuthError(error) }));
    } finally {
      setSaving((current) => ({ ...current, [learner.id]: false }));
    }
  };

  const saveAll = async () => {
    setProblem('');
    setMessage('');
    const dirty = (learners || []).filter((learner) => isDirty(learner.id));
    const errors = {};
    dirty.forEach((learner) => {
      const value = rowValue(learner.id);
      const problemText = value.absent ? null : validateMark(value.mark, activity.maxMark);
      if (problemText) errors[learner.id] = problemText;
    });
    if (Object.keys(errors).length) {
      setRowErrors((current) => ({ ...current, ...errors }));
      setProblem('Fix the highlighted marks before saving.');
      return;
    }
    setBulkBusy(true);
    try {
      await lms.recordGradesBulk({
        activity,
        actor,
        entries: dirty.map((learner) => ({ learner: { uid: learner.id, fullName: learner.fullName }, ...rowValue(learner.id) }))
      });
      setDrafts({});
      setMessage(`${dirty.length} mark(s) saved. ${own ? 'Learners and parents see them now.' : 'The principal sees them now; learners and parents see them after the principal approves.'}`);
    } catch (error) {
      setProblem(friendlyAuthError(error));
    } finally {
      setBulkBusy(false);
    }
  };

  const dirtyCount = (learners || []).filter((learner) => isDirty(learner.id)).length;
  const recorded = Object.values(grades).filter((grade) => !grade.absent);
  const average = recorded.length ? Math.round((recorded.reduce((total, grade) => total + (grade.percentage || 0), 0) / recorded.length) * 10) / 10 : null;

  const exportMarks = () =>
    downloadCsv(`${activity.className}_${activity.subject}_${activity.title}`.replace(/\s+/g, '_'), [
      { label: 'Learner', key: 'fullName' },
      { label: 'Admission no', key: 'admissionNo' },
      { label: 'Mark', value: (row) => (grades[row.id] ? (grades[row.id].absent ? 'ABSENT' : grades[row.id].mark) : '') },
      { label: 'Out of', value: () => activity.maxMark },
      { label: 'Percentage', value: (row) => (grades[row.id] && grades[row.id].percentage !== null ? grades[row.id].percentage : '') },
      { label: 'Symbol', value: (row) => (grades[row.id] ? grades[row.id].symbol : '') },
      { label: 'Feedback', value: (row) => (grades[row.id] ? grades[row.id].feedback : '') }
    ], learners || []);

  return (
    <section className="card">
      <div className="section-head">
        <div>
          <p className="eyebrow">
            {activity.className} · {activity.subject} · Term {activity.term} {activity.year}
          </p>
          <h2>
            {activity.type}: {activity.title}
          </h2>
          <p className="muted small">
            Out of {activity.maxMark} · {activity.mode === 'online' ? `Online submission${activity.dueDate ? `, due ${formatDate(activity.dueDate)}` : ''}` : 'Manual entry'}
            {average !== null ? ` · Class average ${average}%` : ''}
          </p>
        </div>
        <div className="button-row">
          <button type="button" className="button button--ghost button--small" onClick={exportMarks}>
            Export CSV
          </button>
          <button type="button" className="button button--ghost button--small" onClick={onClose}>
            Back to list
          </button>
        </div>
      </div>
      {activity.description && <p>{activity.description}</p>}
      {activity.attachmentUrl && (
        <p>
          <a href={activity.attachmentUrl} target="_blank" rel="noreferrer">
            Attachment: {activity.attachmentName || 'download'}
          </a>
        </p>
      )}
      <Alert tone="success" onDismiss={() => setMessage('')}>
        {message}
      </Alert>
      <Alert tone="error" onDismiss={() => setProblem('')}>
        {problem}
      </Alert>

      {activity.reviewNote ? (
        <Alert tone="warning">The principal sent these marks back: {activity.reviewNote}</Alert>
      ) : Object.values(grades).some((grade) => grade.released !== true) ? (
        <p className="muted small">Marks that are new or changed wait for the principal. Learners and parents see them after the approval.</p>
      ) : Object.keys(grades).length > 0 ? (
        <p className="muted small">{own ? 'You are the principal, so your marks need no other approval.' : 'The principal approved these marks.'} Learners and parents see them.</p>
      ) : null}

      {learners === null ? (
        <Spinner label="Loading class list" />
      ) : learners.length === 0 ? (
        isGroup ? (
          <EmptyState title={`No learners in ${activity.className} yet`}>
            Add the learners who take this subject under Subject groups. Marks can be entered as soon as learners are added.
          </EmptyState>
        ) : (
          <EmptyState title="No learners in this class">The principal's office adds learners to classes.</EmptyState>
        )
      ) : (
        <>
          <div className="table-scroll">
            <table className="data-table grade-table">
              <thead>
                <tr>
                  <th>Learner</th>
                  {activity.mode === 'online' && <th>Submission</th>}
                  <th>Mark / {activity.maxMark}</th>
                  <th>Absent</th>
                  <th>Feedback</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {learners.map((learner) => {
                  const value = rowValue(learner.id);
                  const grade = grades[learner.id];
                  const submission = submissions[learner.id];
                  const dirty = isDirty(learner.id);
                  const preview = value.absent ? null : percentageOf(value.mark, activity.maxMark);
                  return (
                    <tr key={learner.id} className={rowErrors[learner.id] ? 'is-error' : dirty ? 'is-dirty' : ''}>
                      <td>
                        {learner.fullName}
                        {(learner.admissionNo || isGroup) && (
                          <small className="block muted">{[isGroup ? learner.className : '', learner.admissionNo].filter(Boolean).join(' · ')}</small>
                        )}
                      </td>
                      {activity.mode === 'online' && (
                        <td className="small">
                          {submission ? (
                            <>
                              <span className={`tag ${submission.status === 'graded' ? 'tag--ok' : 'tag--ochre'}`}>{submission.status === 'graded' ? 'Graded' : 'Submitted'}</span>
                              {submission.late && <span className="tag tag--warn">Late</span>}
                              <SubmissionAttachments submission={submission} />
                              {submission.text && <span className="block submission-text">{submission.text}</span>}
                              <small className="block muted">{formatDateTime(submission.submittedAt)}</small>
                            </>
                          ) : (
                            <span className="muted">Not submitted</span>
                          )}
                        </td>
                      )}
                      <td>
                        <input
                          className="mark-input"
                          type="number"
                          inputMode="decimal"
                          min="0"
                          max={activity.maxMark}
                          step="0.5"
                          value={value.absent ? '' : value.mark}
                          disabled={value.absent}
                          onChange={(event) => updateDraft(learner.id, { mark: event.target.value })}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') {
                              event.preventDefault();
                              saveRow(learner);
                            }
                          }}
                          aria-label={`Mark for ${learner.fullName}`}
                        />
                        {preview !== null && <small className="block muted">{preview}% · {symbolForPercentage(preview)}</small>}
                      </td>
                      <td>
                        <input type="checkbox" checked={value.absent} onChange={(event) => updateDraft(learner.id, { absent: event.target.checked })} aria-label={`${learner.fullName} absent`} />
                      </td>
                      <td>
                        <input
                          className="feedback-input"
                          value={value.feedback}
                          maxLength={500}
                          onChange={(event) => updateDraft(learner.id, { feedback: event.target.value })}
                          placeholder="Feedback for learner and parent"
                          aria-label={`Feedback for ${learner.fullName}`}
                        />
                      </td>
                      <td className="nowrap">
                        {rowErrors[learner.id] ? (
                          <small className="error-text">{rowErrors[learner.id]}</small>
                        ) : dirty ? (
                          <button type="button" className="button button--small" onClick={() => saveRow(learner)} disabled={saving[learner.id]}>
                            {saving[learner.id] ? 'Saving…' : 'Save'}
                          </button>
                        ) : grade ? (
                          <span className="saved-mark" title={`Saved ${formatDateTime(grade.updatedAt)}`}>
                            <SymbolPill symbol={grade.symbol} percentage={grade.percentage} /> Live
                          </span>
                        ) : (
                          <span className="muted small">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="sticky-actions">
            <span className="muted small">{dirtyCount ? `${dirtyCount} unsaved change(s)` : 'All marks saved'}</span>
            <button type="button" className="button" onClick={saveAll} disabled={!dirtyCount || bulkBusy}>
              {bulkBusy ? 'Saving…' : `Save all${dirtyCount ? ` (${dirtyCount})` : ''}`}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function ActivitiesSection({ activities, classes, actor, profile, openActivityId, setOpenActivityId }) {
  const [filter, setFilter] = useState('all');
  const [problem, setProblem] = useState('');
  const openActivity = activities.find((activity) => activity.id === openActivityId);

  if (openActivity) {
    return <ActivityGrading activity={openActivity} actor={actor} onClose={() => setOpenActivityId(null)} />;
  }

  const visible = activities.filter((activity) => filter === 'all' || activity.classId === filter);
  const groupOptions = [...new Map(activities.filter((activity) => activity.audience === 'subject').map((activity) => [activity.classId, activity.className])).entries()];

  return (
    <div className="stack">
      <ActivityForm classes={classes} subjects={profile.subjects || []} actor={actor} onCreated={(id) => setOpenActivityId(id)} />
      <section className="card">
        <div className="section-head">
          <h2>My activities</h2>
          <label className="inline-field">
            <span>Class</span>
            <select value={filter} onChange={(event) => setFilter(event.target.value)}>
              <option value="all">All classes and groups</option>
              {classes.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
              {groupOptions.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <Alert tone="error" onDismiss={() => setProblem('')}>
          {problem}
        </Alert>
        {visible.length === 0 ? (
          <p className="muted">No activities yet. Create one above.</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Activity</th>
                  <th>Class</th>
                  <th>Subject</th>
                  <th>Term</th>
                  <th>Mode</th>
                  <th>Created</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {visible.map((activity) => (
                  <tr key={activity.id}>
                    <td>
                      <strong>{activity.title}</strong>
                      <small className="block muted">
                        {activity.type} · out of {activity.maxMark}
                      </small>
                    </td>
                    <td>
                      {activity.className}
                      {activity.audience === 'subject' && <small className="block muted">Subject group</small>}
                    </td>
                    <td>{activity.subject}</td>
                    <td>
                      T{activity.term} {activity.year}
                    </td>
                    <td>{activity.mode === 'online' ? `Online${activity.dueDate ? ` · due ${formatDate(activity.dueDate)}` : ''}` : 'Manual'}</td>
                    <td className="nowrap">{timeAgo(activity.createdAt)}</td>
                    <td className="nowrap">
                      <button type="button" className="button button--small" onClick={() => setOpenActivityId(activity.id)}>
                        Enter marks
                      </button>
                      <ConfirmButton
                        className="button button--ghost button--small"
                        confirmText="Delete with all marks?"
                        onConfirm={() => lms.deleteActivity(activity, actor).catch((error) => setProblem(friendlyAuthError(error)))}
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
    </div>
  );
}

// ===========================================================================
// Live gradebook (continuous test series logger)
// ===========================================================================

function LiveGradebook({ activities, classes }) {
  const classIds = [...new Set(activities.map((activity) => activity.classId))];
  const [classId, setClassId] = useState(classIds[0] || '');
  const subjectsForClass = [...new Set(activities.filter((activity) => activity.classId === classId).map((activity) => activity.subject))];
  const [subject, setSubject] = useState(subjectsForClass[0] || '');
  const [term, setTerm] = useState(currentSchoolTerm());
  const [year, setYear] = useState(new Date().getFullYear());
  const [learners, setLearners] = useState([]);
  const [gradeMap, setGradeMap] = useState({});

  useEffect(() => {
    if (!classId && classIds.length) setClassId(classIds[0]);
  }, [classIds.join('|')]);

  useEffect(() => {
    if (subjectsForClass.length && !subjectsForClass.includes(subject)) setSubject(subjectsForClass[0]);
  }, [classId, subjectsForClass.join('|')]);

  const columns = activities
    .filter((activity) => activity.classId === classId && activity.subject === subject && Number(activity.term) === Number(term) && Number(activity.year) === Number(year))
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  const columnKey = columns.map((activity) => activity.id).join('|');

  useEffect(() => {
    if (!classId) return undefined;
    return lms.subscribeLearnersByClass(classId, setLearners, () => setLearners([]));
  }, [classId]);

  useEffect(() => {
    setGradeMap({});
    const unsubscribers = columns.map((activity) =>
      lms.subscribeActivityGrades(activity.id, (grades) => {
        const byLearner = {};
        grades.forEach((grade) => {
          byLearner[grade.id] = grade;
        });
        setGradeMap((current) => ({ ...current, [activity.id]: byLearner }));
      })
    );
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, [columnKey]);

  const learnerAverage = (learnerId) => {
    const values = columns
      .map((activity) => gradeMap[activity.id] && gradeMap[activity.id][learnerId])
      .filter((grade) => grade && !grade.absent && grade.percentage !== null && grade.percentage !== undefined)
      .map((grade) => grade.percentage);
    return values.length ? Math.round((values.reduce((total, value) => total + value, 0) / values.length) * 10) / 10 : null;
  };

  const cellText = (activity, learnerId) => {
    const grade = gradeMap[activity.id] && gradeMap[activity.id][learnerId];
    if (!grade) return '';
    return grade.absent ? 'ABS' : grade.mark;
  };

  const className = (classes.find((item) => item.id === classId) || {}).name || (activities.find((activity) => activity.classId === classId) || {}).className || '';
  const exportColumns = [
    { label: 'Learner', key: 'fullName' },
    ...columns.map((activity) => ({ label: `${activity.title} (/${activity.maxMark})`, value: (row) => cellText(activity, row.id) })),
    { label: 'Average %', value: (row) => learnerAverage(row.id) ?? '' },
    { label: 'Symbol', value: (row) => symbolForPercentage(learnerAverage(row.id)) }
  ];

  if (activities.length === 0) {
    return <EmptyState title="No marks yet">Create an activity and enter marks; the gradebook builds itself live.</EmptyState>;
  }

  return (
    <section className="card">
      <div className="toolbar">
        <label className="inline-field">
          <span>Class</span>
          <select value={classId} onChange={(event) => setClassId(event.target.value)}>
            {classIds.map((id) => (
              <option key={id} value={id}>
                {(classes.find((item) => item.id === id) || {}).name || (activities.find((activity) => activity.classId === id) || {}).className || id}
              </option>
            ))}
          </select>
        </label>
        <label className="inline-field">
          <span>Subject</span>
          <select value={subject} onChange={(event) => setSubject(event.target.value)}>
            {subjectsForClass.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <label className="inline-field">
          <span>Term</span>
          <select value={term} onChange={(event) => setTerm(Number(event.target.value))}>
            {TERMS.map((item) => (
              <option key={item} value={item}>
                Term {item}
              </option>
            ))}
          </select>
        </label>
        <label className="inline-field">
          <span>Year</span>
          <input type="number" value={year} onChange={(event) => setYear(Number(event.target.value))} className="input--short" />
        </label>
        <button type="button" className="button button--ghost button--small" onClick={() => downloadCsv(`Gradebook_${className}_${subject}_T${term}_${year}`, exportColumns, learners)}>
          Export CSV
        </button>
        <button
          type="button"
          className="button button--ghost button--small"
          onClick={() => printReport({ title: `${subject} test series — ${className}`, subtitle: `Term ${term}, ${year}`, sections: [{ columns: exportColumns, rows: learners }] })}
        >
          Print
        </button>
      </div>
      {columns.length === 0 ? (
        <p className="muted">No {subject} activities for this class in Term {term} {year}.</p>
      ) : (
        <div className="table-scroll">
          <table className="data-table gradebook">
            <thead>
              <tr>
                <th>Learner</th>
                {columns.map((activity) => (
                  <th key={activity.id} title={`${activity.type}, out of ${activity.maxMark}`}>
                    {activity.title}
                    <small className="block muted">/{activity.maxMark}</small>
                  </th>
                ))}
                <th>Average</th>
              </tr>
            </thead>
            <tbody>
              {learners.map((learner) => {
                const average = learnerAverage(learner.id);
                return (
                  <tr key={learner.id}>
                    <td>{learner.fullName}</td>
                    {columns.map((activity) => (
                      <td key={activity.id} className="center">
                        {cellText(activity, learner.id)}
                      </td>
                    ))}
                    <td className="nowrap">
                      {average !== null ? `${average}% ` : ''}
                      <SymbolPill symbol={symbolForPercentage(average)} percentage={average} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

// ===========================================================================
// Attendance
// ===========================================================================

function AttendanceRegister({ classes, actor }) {
  const myClasses = classes.filter((item) => item.classTeacherUid === actor.uid);
  const [classId, setClassId] = useState((myClasses[0] || classes[0] || {}).id || '');
  const [date, setDate] = useState(todayIso());
  const [learners, setLearners] = useState([]);
  const [statuses, setStatuses] = useState({});
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [problem, setProblem] = useState('');

  useEffect(() => {
    if (!classId && classes.length) setClassId((myClasses[0] || classes[0]).id);
  }, [classes.length]);

  useEffect(() => {
    if (!classId) return undefined;
    return lms.subscribeLearnersByClass(classId, setLearners, () => setLearners([]));
  }, [classId]);

  useEffect(() => {
    if (!learners.length) return;
    let active = true;
    setLoading(true);
    lms
      .getClassAttendance(learners, date)
      .then((existing) => {
        if (!active) return;
        const next = {};
        learners.forEach((learner) => {
          next[learner.id] = existing[learner.id] || 'present';
        });
        setStatuses(next);
      })
      .catch((error) => setProblem(friendlyAuthError(error)))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [learners, date]);

  const save = async () => {
    setProblem('');
    setMessage('');
    const selectedClass = classes.find((item) => item.id === classId);
    try {
      await lms.saveAttendance({
        classId,
        className: selectedClass ? selectedClass.name : '',
        date,
        records: learners.map((learner) => ({ learnerUid: learner.id, learnerName: learner.fullName, status: statuses[learner.id] || 'present' })),
        actor
      });
      setMessage(`Attendance for ${date} saved. Parents can see it now.`);
    } catch (error) {
      setProblem(friendlyAuthError(error));
    }
  };

  const counts = ATTENDANCE_STATUSES.reduce((totals, status) => {
    totals[status] = Object.values(statuses).filter((value) => value === status).length;
    return totals;
  }, {});

  return (
    <section className="card">
      <div className="toolbar">
        <label className="inline-field">
          <span>Class</span>
          <select value={classId} onChange={(event) => setClassId(event.target.value)}>
            {classes.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label className="inline-field">
          <span>Date</span>
          <input type="date" value={date} max={todayIso()} onChange={(event) => setDate(event.target.value)} />
        </label>
        <button
          type="button"
          className="button button--ghost button--small"
          onClick={() => setStatuses(Object.fromEntries(learners.map((learner) => [learner.id, 'present'])))}
        >
          Mark all present
        </button>
      </div>
      <Alert tone="success" onDismiss={() => setMessage('')}>
        {message}
      </Alert>
      <Alert tone="error" onDismiss={() => setProblem('')}>
        {problem}
      </Alert>
      {loading ? (
        <Spinner label="Loading register" />
      ) : learners.length === 0 ? (
        <p className="muted">No learners in this class.</p>
      ) : (
        <>
          <p className="muted small">
            Present {counts.present} · Absent {counts.absent} · Late {counts.late} · Excused {counts.excused}
          </p>
          <ul className="register">
            {learners.map((learner) => (
              <li key={learner.id}>
                <span>{learner.fullName}</span>
                <div className="segmented segmented--small" role="radiogroup" aria-label={`Attendance for ${learner.fullName}`}>
                  {ATTENDANCE_STATUSES.map((status) => (
                    <button
                      key={status}
                      type="button"
                      role="radio"
                      aria-checked={statuses[learner.id] === status}
                      className={`${statuses[learner.id] === status ? 'is-active' : ''} status--${status}`}
                      onClick={() => setStatuses((current) => ({ ...current, [learner.id]: status }))}
                    >
                      {status[0].toUpperCase() + status.slice(1)}
                    </button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
          <button type="button" className="button" onClick={save}>
            Save register
          </button>
        </>
      )}
    </section>
  );
}

// ===========================================================================
// Class notices
// ===========================================================================

function TeacherNotices({ classes, actor }) {
  const [notices, setNotices] = useState([]);
  const [form, setForm] = useState({ title: '', body: '', classId: '', category: 'Academic', pinned: false });
  const [problem, setProblem] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => lms.subscribeAllNotices((list) => setNotices(list.filter((notice) => notice.authorUid === actor.uid))), [actor.uid]);

  const submit = async (event) => {
    event.preventDefault();
    setProblem('');
    setMessage('');
    const selectedClass = classes.find((item) => item.id === form.classId);
    if (!selectedClass) {
      setProblem('Choose a class.');
      return;
    }
    try {
      await lms.createNotice({ ...form, audience: 'class', className: selectedClass.name }, actor);
      setForm({ ...form, title: '', body: '', pinned: false });
      setMessage(`Posted to ${selectedClass.name}. Learners and parents see it immediately.`);
    } catch (error) {
      setProblem(friendlyAuthError(error));
    }
  };

  return (
    <div className="split split--wide-right">
      <form className="card form-grid" onSubmit={submit}>
        <h2>Post to a class</h2>
        <Alert tone="success" onDismiss={() => setMessage('')}>
          {message}
        </Alert>
        <Alert tone="error" onDismiss={() => setProblem('')}>
          {problem}
        </Alert>
        <Field label="Class">
          <select required value={form.classId} onChange={(event) => setForm({ ...form, classId: event.target.value })}>
            <option value="">Choose a class</option>
            {classes.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Title">
          <input required maxLength={140} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} />
        </Field>
        <Field label="Message">
          <textarea required rows={5} maxLength={4000} value={form.body} onChange={(event) => setForm({ ...form, body: event.target.value })} />
        </Field>
        <Field label="Category">
          <select value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>
            {['Academic', 'Homework', 'Examinations', 'Events', 'Parents', 'General'].map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </Field>
        <label className="checkbox">
          <input type="checkbox" checked={form.pinned} onChange={(event) => setForm({ ...form, pinned: event.target.checked })} />
          Pin to the top
        </label>
        <button type="submit" className="button">
          Post notice
        </button>
      </form>
      <section className="card">
        <h2>My notices</h2>
        {notices.length === 0 ? (
          <p className="muted">You have not posted any class notices yet.</p>
        ) : (
          <ul className="notice-list notice-list--compact">
            {notices.map((notice) => (
              <li key={notice.id} className="notice-card">
                <div className="notice-card__meta">
                  <span className="tag">{notice.className}</span>
                  <time>{timeAgo(notice.createdAt)}</time>
                </div>
                <h3>{notice.title}</h3>
                <p className="notice-card__body">{notice.body}</p>
                <ConfirmButton className="button button--ghost button--small" onConfirm={() => lms.deleteNotice(notice, actor)}>
                  Remove
                </ConfirmButton>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

// ===========================================================================
// Messages
// ===========================================================================

function TeacherMessages({ activities, classes, actor }) {
  // Parents a teacher can message: those of learners in the teacher's own class, in classes and
  // subject groups the teacher has set activities for, and in every class on the teacher's timetable.
  const [timetable, setTimetable] = useState(null);
  useEffect(() => staffDirectory.subscribeTimetable(actor, setTimetable), [actor.uid, actor.displayName]);
  const timetableClassIds = useMemo(() => {
    if (!timetable || !timetable.days) return [];
    const tokens = new Set();
    Object.values(timetable.days).forEach((periodsOfDay) =>
      Object.values(periodsOfDay || {}).forEach((lesson) => (lesson.classes || []).forEach((token) => tokens.add(token)))
    );
    return [...tokens].map((token) => matchClassToken(token, classes)).filter(Boolean).map((item) => item.id);
  }, [timetable, classes]);
  const relevantClassIds = useMemo(
    () =>
      [
        ...new Set([
          ...activities.map((activity) => activity.classId),
          ...classes.filter((item) => item.classTeacherUid === actor.uid).map((item) => item.id),
          ...timetableClassIds
        ])
      ].filter(Boolean),
    [activities, classes, actor.uid, timetableClassIds]
  );
  const [learnersByClass, setLearnersByClass] = useState({});

  useEffect(() => {
    const unsubscribers = relevantClassIds.map((classId) =>
      lms.subscribeLearnersByClass(classId, (learners) => setLearnersByClass((current) => ({ ...current, [classId]: learners })))
    );
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, [relevantClassIds.join('|')]);

  const [staff, setStaff] = useState([]);
  useEffect(() => lms.subscribeStaffProfiles(setStaff, () => setStaff([])), []);

  const contacts = useMemo(() => {
    const list = staff.filter((person) => person.uid && person.uid !== actor.uid).map((person) => ({ uid: person.uid, name: person.displayName, role: 'teacher', context: person.position || 'Staff' }));
    Object.values(learnersByClass)
      .flat()
      .forEach((learner) => {
        list.push({ uid: learner.id, name: learner.fullName, role: 'learner', context: `Learner (${learner.className})` });
        (learner.guardianUids || []).forEach((guardianUid) => {
          list.push({
            uid: guardianUid,
            name: (learner.guardianNames || {})[guardianUid] || 'Parent',
            role: 'parent',
            context: `Parent of ${learner.fullName} (${learner.className})`
          });
        });
      });
    const unique = new Map(list.map((contact) => [contact.uid, contact]));
    return [...unique.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [learnersByClass, staff, actor.uid]);

  return (
    <ChatPanel
      me={{ uid: actor.uid, name: actor.displayName, role: 'teacher' }}
      contacts={contacts}
      emptyHint={
        contacts.length
          ? 'Choose a parent above, or wait for parents and learners to message you.'
          : 'No parents to list yet. Parents appear here for your own class, the classes on your timetable and the classes you set activities for, once the school office has linked them to their children.'
      }
    />
  );
}

// ===========================================================================
// Profile
// ===========================================================================

export function TeacherProfile({ actor, profile, showSubjects = true }) {
  const principal = (profile.roles || [profile.role]).includes('principal');
  const schoolPhoto = useStaffPhoto(profile.displayName);
  const [staffProfile, setStaffProfile] = useState(null);
  const [form, setForm] = useState(null);
  const [progress, setProgress] = useState(null);
  const [message, setMessage] = useState('');
  const [problem, setProblem] = useState('');

  useEffect(() => lms.subscribeStaffProfile(actor.uid, setStaffProfile), [actor.uid]);

  useEffect(() => {
    if (staffProfile !== null && form === null) {
      setForm({
        displayName: (staffProfile && staffProfile.displayName) || profile.displayName,
        position: (staffProfile && staffProfile.position) || (principal ? 'Principal' : 'Teacher'),
        subjects: (principal && profile.subjects) || (staffProfile && staffProfile.subjects) || profile.subjects || [],
        qualifications: (staffProfile && staffProfile.qualifications) || '',
        bio: (staffProfile && staffProfile.bio) || '',
        photoURL: (staffProfile && staffProfile.photoURL) || '',
        visible: staffProfile ? staffProfile.visible !== false : true
      });
    }
  }, [staffProfile, form, profile]);

  if (!form) return <Spinner label="Loading profile" />;

  const save = async (event) => {
    event.preventDefault();
    setMessage('');
    setProblem('');
    try {
      const photoURL = form.photoURL;
      await lms.saveStaffProfile(actor.uid, { ...form, photoURL, uid: actor.uid, email: profile.schoolEmail ?? profile.email }, actor);
      await authRepository.updateOwnProfile({ displayName: form.displayName, photoURL, ...(principal ? { subjects: form.subjects } : {}) });
      setMessage('Profile saved. The public staff directory shows it now.');
    } catch (error) {
      setProblem(friendlyAuthError(error));
    } finally {
      setProgress(null);
    }
  };

  return (
    <form className="card form-grid form-grid--two" onSubmit={save}>
      <div className="span-all profile-header">
        <Avatar name={form.displayName} photoURL={form.photoURL || schoolPhoto} size={96} />
        <label className="button button--ghost button--small file-button">
          Change photo
          <input
            type="file"
            accept="image/*"
            onChange={async (event) => {
              const chosen = event.target.files[0];
              event.target.value = '';
              if (!chosen) return;
              setProblem('');
              try {
                const photo = await lms.uploadStaffPhoto(actor.uid, chosen, setProgress);
                setForm((current) => ({ ...current, photoURL: photo.url }));
                setMessage('Photo ready. Press “Save profile” to publish it.');
              } catch (error) {
                setProblem(error.message);
              } finally {
                setProgress(null);
              }
            }}
          />
        </label>
      </div>
      <Alert tone="success" onDismiss={() => setMessage('')}>
        {message}
      </Alert>
      <Alert tone="error" onDismiss={() => setProblem('')}>
        {problem}
      </Alert>
      <Field label="Name as shown publicly">
        <input required value={form.displayName} onChange={(event) => setForm({ ...form, displayName: event.target.value })} />
      </Field>
      <Field label="Position">
        <input value={form.position} onChange={(event) => setForm({ ...form, position: event.target.value })} />
      </Field>
      {showSubjects && (
        <Field label="Department" hint="The principal’s office sets the department.">
          <input readOnly value={(profile.headOf || []).join(', ') || profile.department || staffProfile?.department || 'Not set yet'} />
        </Field>
      )}
      <Field label="Qualifications" hint="e.g. B.Ed (Hons) Mathematics, University of Namibia">
        <input value={form.qualifications} onChange={(event) => setForm({ ...form, qualifications: event.target.value })} />
      </Field>
{showSubjects && (
      <fieldset className="span-all checkbox-grid">
        <legend>Subjects</legend>
        {SUBJECTS.map((subject) => (
          <label key={subject} className="checkbox">
            <input
              type="checkbox"
              checked={form.subjects.includes(subject)}
              onChange={(event) =>
                setForm({ ...form, subjects: event.target.checked ? [...form.subjects, subject] : form.subjects.filter((item) => item !== subject) })
              }
            />
            {subject}
          </label>
        ))}
      </fieldset>
      )}
      <Field label="Short introduction" className="span-all">
        <textarea rows={3} maxLength={600} value={form.bio} onChange={(event) => setForm({ ...form, bio: event.target.value })} />
      </Field>
      <label className="checkbox span-all">
        <input type="checkbox" checked={form.visible} onChange={(event) => setForm({ ...form, visible: event.target.checked })} />
        Show my profile in the public staff directory
      </label>
      <ProgressBar value={progress} />
      <div className="span-all">
        <button type="submit" className="button">
          Save profile
        </button>
      </div>
    </form>
  );
}

// ===========================================================================
// My timetable and subject groups
// ===========================================================================

/** The teacher's own timetable, imported from the school's aSc teachers' timetable PDF. */
function MyTimetable({ actor }) {
  const [timetable, setTimetable] = useState(undefined);
  useEffect(() => staffDirectory.subscribeTimetable(actor, setTimetable), [actor.uid, actor.displayName]);
  return (
    <section className="card">
      <h2>My timetable</h2>
      {timetable === undefined ? (
        <Spinner label="Loading your timetable" />
      ) : !timetable ? (
        <EmptyState title="Your timetable has not been imported yet">
          The school office imports the teachers' timetables from aSc. If yours is missing after an import, ask them to link your page to your account.
        </EmptyState>
      ) : (
        <TimetableViewer timetable={timetable} />
      )}
    </section>
  );
}

/** Teachers allocate learners to the subject groups of the subjects they teach. */
function TeacherSubjectGroups({ classes, actor, profile }) {
  const [learners, setLearners] = useState(null);
  useEffect(() => lms.subscribeAllLearners(setLearners, () => setLearners([])), []);
  const mySubjects = profile.subjects || [];
  if (learners === null) return <Spinner label="Loading learners" />;
  return (
    <div className="stack">
      {mySubjects.length === 0 && (
        <Alert tone="warning">
          Your subjects are not recorded on your account yet, so every subject is listed. {(profile.roles || [profile.role]).includes('principal') ? 'Tick them under My profile.' : 'Ask the school office to record the subjects you teach.'}
        </Alert>
      )}
      <SubjectGroupsManager
        learners={learners}
        classes={classes}
        actor={actor}
        allowedSubjects={mySubjects}
        intro="Show which learners take each subject you teach. Tick “Whole class” where every learner in the class takes it (for example the A or B class), or tick individual learners from any class for split classes and electives. Activities you set for the subject group reach exactly these learners."
      />
    </div>
  );
}

// ===========================================================================
// Page
// ===========================================================================

export default function TeacherPortal() {
  const { actor, profile } = useSession();
  const [section, setSection] = usePortalSection('dashboard');
  const [params, setParams] = useSearchParams();
  const [activities, setActivities] = useState([]);
  const [classes, setClasses] = useState([]);
  const [pending, setPending] = useState([]);
  const [openActivityId, setOpenActivityId] = useState(null);

  useEffect(() => lms.subscribeTeacherActivities(actor.uid, setActivities), [actor.uid]);
  useEffect(() => lms.subscribeClasses(setClasses), []);
  useEffect(() => lms.subscribeTeacherPendingSubmissions(actor.uid, setPending, () => setPending([])), [actor.uid]);

  const openActivity = (activityId) => {
    setOpenActivityId(activityId);
    setSection('activities');
  };

  const inHub = section === 'hub';
  const hubPage = params.get('page') || 'home';
  const select = (id) => (id.startsWith('hub:') ? setParams({ section: 'hub', page: id.slice(4) }) : setSection(id));
  const heads = profile.headOf || [];
  const sections = SECTIONS.filter((item) => item.only !== 'head' || heads.length).map((item) => (item.id === 'dashboard' && pending.length ? { ...item, badge: pending.length } : item));

  return (
    <PortalShell title="Teacher Hub" sections={sections} active={inHub ? (hubPage.startsWith('approvals') ? 'department' : `hub:${HUB_MENU[hubPage.split('/')[0]] || hubPage.split('/')[0]}`) : section} onSelect={select} wide={inHub} bare={inHub}>
      {inHub && <HubFrame page={hubPage} />}
      {section === 'dashboard' && profile.rosterId && Date.now() - profile.createdAt < 30 * 60000 && (
        <Alert tone="success">
          Welcome, {profile.displayName}. Your account is ready. From now on, sign in with the username <strong>{profile.username}</strong> and your own password.
        </Alert>
      )}
      {section === 'dashboard' && <TeacherDashboard activities={activities} pending={pending} classes={classes} actor={actor} onOpenActivity={openActivity} />}
      {section === 'activities' && (
        <ActivitiesSection
          activities={activities}
          classes={classes}
          actor={actor}
          profile={profile}
          openActivityId={openActivityId}
          setOpenActivityId={setOpenActivityId}
        />
      )}
      {section === 'department' && heads.length > 0 && <DepartmentPage departments={heads} onOpenSheets={(id) => select(`hub:approvals/${id}`)} />}
      {section === 'gradebook' && <LiveGradebook activities={activities} classes={classes} />}
      {section === 'attendance' && <AttendanceRegister classes={classes} actor={actor} />}
      {section === 'notices' && <TeacherNotices classes={classes} actor={actor} />}
      {section === 'messages' && <TeacherMessages activities={activities} classes={classes} actor={actor} />}
      {section === 'timetable' && (
        <div className="stack">
          <MyTimetable actor={actor} />
          <section className="card">
            <h2>Class timetables</h2>
            <p className="muted small">You can edit the timetable of any class you are class teacher of. Other timetables are read-only.</p>
            <TimetableViewer allowClassPicker editable actor={actor} />
          </section>
        </div>
      )}
      {section === 'subjects' && <TeacherSubjectGroups classes={classes} actor={actor} profile={profile} />}
      {section === 'live' && <LiveUpdatesManager actor={actor} />}
      {section === 'profile' && (
        <div className="stack">
          <TeacherProfile actor={actor} profile={profile} />
          <AccountSecurity />
        </div>
      )}
    </PortalShell>
  );
}
