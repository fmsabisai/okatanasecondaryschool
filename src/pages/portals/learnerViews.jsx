import Sign from '../../components/Sign.jsx';
import { SECTION_ICONS } from '../../components/PortalShell.jsx';
import { subjectIcon } from '../../components/Icon.jsx';
import React, { useEffect, useMemo, useState } from 'react';
import TimetableViewer from '../../components/TimetableViewer.jsx';
import NoticeBoard from '../../components/NoticeBoard.jsx';
import SubmissionAttachments from '../../components/SubmissionAttachments.jsx';
import TermReports from '../../components/TermReports.jsx';
import TestSeriesLogView from '../../components/TestSeriesLogView.jsx';
import { Alert, EmptyState, Field, ProgressBar, Spinner, StatCard, SymbolPill, Tabs } from '../../components/ui.jsx';
import { friendlyAuthError } from '../../services/authService.js';
import { lms, currentSchoolTerm, symbolForPercentage } from '../../services/lmsService.js';
import { formatDate, formatDateTime, timeAgo, todayIso } from '../../utils/exportHelper.js';

/**
 * Building blocks shared by the two halves of the Family Hub: the Learner portal
 * (LearnerPortal.jsx) and the Parent portal (ParentPortal.jsx).
 */

const ICON_PATHS = {
  home: 'M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  task: 'M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9',
  clock: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',
  check: 'M8 2v4M16 2v4M3 9h18M5 4h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM9 15l2 2 4-4',
  chat: 'M21 12a8 8 0 0 1-11.6 7.1L4 21l1.9-5.4A8 8 0 1 1 21 12z',
  bed: 'M3 18V6M3 14h18v4M21 14v-2a3 3 0 0 0-3-3H9v5M6 11a1.5 1.5 0 1 0 0-.01',
  bell: 'M18 16v-5a6 6 0 1 0-12 0v5l-2 2h16zM10 21a2 2 0 0 0 4 0'
};

export function SectionIcon({ name }) {
  return (
    <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICON_PATHS[name]} />
    </svg>
  );
}

export function firstName(fullName) {
  return String(fullName || '').trim().split(/\s+/)[0] || '';
}

// ---------------------------------------------------------------------------
// Tasks: hand in work (learner) or follow it (parent)
// ---------------------------------------------------------------------------

export function TaskCard({ activity, learner, canSubmit }) {
  const [submission, setSubmission] = useState(undefined);
  const [text, setText] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [keepPhotos, setKeepPhotos] = useState([]);
  const [newPhotos, setNewPhotos] = useState([]);
  const [progress, setProgress] = useState(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [editing, setEditing] = useState(false);

  useEffect(() => lms.subscribeMySubmission(activity.id, learner.id, setSubmission, () => setSubmission({ status: 'graded' })), [activity.id, learner.id]);

  useEffect(() => {
    if (submission && !editing) {
      setText(submission.text || '');
      setLinkUrl(submission.linkUrl || '');
      setKeepPhotos(submission.photos || []);
    }
  }, [submission, editing]);

  const overdue = activity.dueDate && Date.now() > activity.dueDate;
  const graded = submission && submission.status === 'graded';
  const photoCount = keepPhotos.length + newPhotos.length;
  const statusLabel = graded ? 'Marked' : submission ? 'Handed in' : overdue ? 'Late – not handed in' : 'To do';

  const addPhotos = (event) => {
    const chosen = [...event.target.files];
    event.target.value = '';
    setProblem('');
    const images = chosen.filter((file) => file.type.startsWith('image/'));
    if (images.length < chosen.length) {
      setProblem('Only photos can be attached. For a PDF or Word file, upload it to Google Drive and paste the share link.');
    }
    if (photoCount + images.length > 3) {
      setProblem('You can attach at most three photos.');
      return;
    }
    setNewPhotos((current) => [...current, ...images]);
  };

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setProblem('');
    try {
      await lms.submitTask({
        activity,
        learner: { uid: learner.id, fullName: learner.fullName },
        text,
        linkUrl,
        photos: newPhotos,
        keepPhotos,
        onProgress: setProgress
      });
      setNewPhotos([]);
      setEditing(false);
    } catch (error) {
      setProblem(friendlyAuthError(error));
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  return (
    <article className={`card task-card ${graded ? 'task-card--graded' : submission ? 'task-card--submitted' : overdue ? 'task-card--overdue' : ''}`}>
      <header className="task-card__header">
        <Sign icon={graded ? 'seal-check' : submission ? 'check-circle' : overdue ? 'warning-circle' : subjectIcon(activity.subject)} tone={graded ? 'green' : submission ? 'gold' : overdue ? 'red' : 'blue'} size={44} />
        <div>
          <p className="task-card__kind">
            {activity.subject} · {activity.type}
            {activity.audience === 'subject' ? ` · ${activity.className}` : ''}
          </p>
          <h3>{activity.title}</h3>
          <p className="muted small">
            {activity.teacherName} · out of {activity.maxMark}
            {activity.dueDate ? ` · due ${formatDate(activity.dueDate)}` : ''}
          </p>
        </div>
        <span className={`tag ${graded ? 'tag--ok' : submission ? 'tag--ochre' : overdue ? 'tag--warn' : ''}`}>{statusLabel}</span>
      </header>
      {activity.description && <p>{activity.description}</p>}
      {activity.attachmentUrl && (
        <p>
          <a href={activity.attachmentUrl} target="_blank" rel="noreferrer">
            Open: {activity.attachmentName || 'task file'}
          </a>
        </p>
      )}

      {submission === undefined ? (
        <Spinner inline label="Checking" />
      ) : graded && submission.released !== true ? (
        // marked, but the principal has not approved the mark yet
        <div className="feedback-box">
          <p>Marked by the teacher. The mark and the feedback appear here when the principal has approved them.</p>
          <SubmissionAttachments submission={submission} />
        </div>
      ) : graded ? (
        <div className="feedback-box">
          <p>
            <strong>Mark: {submission.mark === null ? 'Absent' : `${submission.mark} / ${submission.maxMark}`}</strong>
          </p>
          {submission.feedback ? <p>Teacher's feedback: “{submission.feedback}”</p> : <p className="muted small">No written feedback.</p>}
          <SubmissionAttachments submission={submission} />
        </div>
      ) : submission && (!editing || !canSubmit) ? (
        <div className="feedback-box">
          <p>
            Handed in {timeAgo(submission.submittedAt)} ({formatDateTime(submission.submittedAt)}){submission.late ? ' — after the due date' : ''}. Waiting for the
            teacher to mark it.
          </p>
          <SubmissionAttachments submission={submission} />
          {canSubmit && (
            <button type="button" className="button button--ghost button--small" onClick={() => setEditing(true)}>
              Change my work
            </button>
          )}
        </div>
      ) : !canSubmit ? (
        <p className="muted small">
          Not handed in yet. {firstName(learner.fullName)} hands in work by signing in with their own learner account.
        </p>
      ) : (
        <form className="form-grid" onSubmit={submit}>
          <Alert tone="error" onDismiss={() => setProblem('')}>
            {problem}
          </Alert>
          {overdue && <Alert tone="warning">The due date has passed. Your work will be marked as late.</Alert>}
          <Field label="Your answer or comment">
            <textarea rows={4} maxLength={10000} value={text} onChange={(event) => setText(event.target.value)} />
          </Field>
          <Field label="Link to your work (optional)" hint="For a PDF, Word or PowerPoint file: upload it to Google Drive, share it with “Anyone with the link” and paste the link.">
            <input type="url" inputMode="url" placeholder="https://drive.google.com/…" value={linkUrl} onChange={(event) => setLinkUrl(event.target.value)} />
          </Field>
          <div className="field">
            <span className="field__label">Photos of written work (optional, up to 3)</span>
            {photoCount > 0 && (
              <div className="submission-photos">
                {keepPhotos.map((photo, index) => (
                  <span key={`keep-${index}`} className="submission-photos__item">
                    <img src={photo} alt="" />
                    <button type="button" aria-label="Remove photo" onClick={() => setKeepPhotos((current) => current.filter((_, position) => position !== index))}>
                      ×
                    </button>
                  </span>
                ))}
                {newPhotos.map((file, index) => (
                  <span key={`new-${index}`} className="submission-photos__item submission-photos__item--new">
                    <small>{file.name}</small>
                    <button type="button" aria-label="Remove photo" onClick={() => setNewPhotos((current) => current.filter((_, position) => position !== index))}>
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
            {photoCount < 3 && (
              <label className="button button--ghost button--small file-button">
                Add photo
                <input type="file" accept="image/*" multiple onChange={addPhotos} />
              </label>
            )}
          </div>
          <ProgressBar value={progress} />
          <div className="button-row">
            <button type="submit" className="button" disabled={busy}>
              {busy ? 'Handing in…' : submission ? 'Hand in again' : 'Hand in'}
            </button>
            {editing && (
              <button type="button" className="button button--ghost" onClick={() => setEditing(false)}>
                Cancel
              </button>
            )}
          </div>
        </form>
      )}
    </article>
  );
}

export function Tasks({ activities, learner, canSubmit }) {
  const [filter, setFilter] = useState('open');
  const online = activities.filter((activity) => activity.mode === 'online');
  const visible = online.filter((activity) => filter === 'all' || !activity.dueDate || activity.dueDate > Date.now() - 14 * 24 * 60 * 60 * 1000);

  if (online.length === 0) {
    return <EmptyState title="No tasks to hand in">When a teacher sets work to hand in online, it appears here.</EmptyState>;
  }

  return (
    <div className="stack">
      <div className="segmented" role="tablist" aria-label="Which tasks">
        <button type="button" className={filter === 'open' ? 'is-active' : ''} onClick={() => setFilter('open')}>
          Current
        </button>
        <button type="button" className={filter === 'all' ? 'is-active' : ''} onClick={() => setFilter('all')}>
          All tasks
        </button>
      </div>
      <div className="card-grid card-grid--wide">
        {visible.map((activity) => (
          <TaskCard key={activity.id} activity={activity} learner={learner} canSubmit={canSubmit} />
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Home
// ---------------------------------------------------------------------------

export function termAverage(entries) {
  const term = currentSchoolTerm();
  const year = new Date().getFullYear();
  const bySubject = {};
  (entries || [])
    .filter((entry) => Number(entry.term) === term && Number(entry.year) === year && !entry.absent && entry.percentage !== null && entry.percentage !== undefined)
    .forEach((entry) => {
      if (!bySubject[entry.subject]) bySubject[entry.subject] = [];
      bySubject[entry.subject].push(entry.percentage);
    });
  const subjectAverages = Object.values(bySubject).map((values) => values.reduce((total, value) => total + value, 0) / values.length);
  if (!subjectAverages.length) return null;
  return Math.round((subjectAverages.reduce((total, value) => total + value, 0) / subjectAverages.length) * 10) / 10;
}

/**
 * Dashboard. `sections` are the portal's sections (shown as big shortcut buttons) and
 * `resultsSection` is the id of the results section ("See all results").
 */
export function Home({ learner, entries, activities, unread, onOpen, isOwnAccount, sections, resultsSection = 'gradebook' }) {
  const recent = [...(entries || [])].sort((a, b) => (b.recordedAt || 0) - (a.recordedAt || 0)).slice(0, 5);
  const upcoming = activities
    .filter((activity) => activity.dueDate && activity.dueDate > Date.now())
    .sort((a, b) => a.dueDate - b.dueDate)
    .slice(0, 4);
  const [tests, setTests] = useState([]);
  useEffect(() => lms.subscribeTestDates(learner, setTests, () => setTests([])), [learner.id, learner.classId, (learner.subjectIds || []).join()]);
  const today = todayIso();
  const comingTests = tests.filter((test) => test.date >= today).slice(0, 6);
  const average = termAverage(entries);
  const tasksOpen = activities.filter((activity) => activity.mode === 'online' && activity.dueDate && activity.dueDate > Date.now()).length;

  return (
    <div className="stack">
      <section className="family-hello card">
        <div>
          <h2>{isOwnAccount ? `Hello, ${firstName(learner.fullName)}` : `${learner.fullName}`}</h2>
          <p className="muted">
            {learner.className}
            {learner.subjects && learner.subjects.length ? ` · ${learner.subjects.length} subjects` : ''}
            {learner.boarder ? ' · Boarder' : ''}
          </p>
        </div>
        <div className="stat-grid stat-grid--compact">
          <StatCard label={`Term ${currentSchoolTerm()} average`} value={average !== null ? `${average}%` : '—'} hint={average !== null ? `Symbol ${symbolForPercentage(average)}` : 'No marks yet this term'} />
          <StatCard label="Tasks due" value={tasksOpen} />
          <StatCard label="New messages" value={unread} tone={unread ? 'warn' : 'default'} />
        </div>
      </section>

      <nav className="family-tiles" aria-label="Go to">
        {sections.filter((section) => section.icon !== 'home').map((section) => (
          <button key={section.id} type="button" className="family-tile" onClick={() => onOpen(section.id)}>
            <Sign icon={SECTION_ICONS[section.id] || 'star'} size={42} />
            <strong>{section.label}</strong>
            <small>{section.icon === 'chat' && unread ? `${unread} new` : section.icon === 'task' && tasksOpen ? `${tasksOpen} due` : section.blurb}</small>
          </button>
        ))}
      </nav>

      <div className="split">
        <section className="card">
          <div className="section-head">
            <h2>Latest marks</h2>
            <span className="live-pill">
              <span className="live-dot" aria-hidden="true" /> Live
            </span>
          </div>
          {entries === null ? (
            <Spinner label="Loading marks" />
          ) : recent.length === 0 ? (
            <p className="muted">No marks yet. They appear here as soon as the principal has approved them.</p>
          ) : (
            <ul className="queue">
              {recent.map((entry) => (
                <li key={entry.id}>
                  <div>
                    <strong>{entry.subject}</strong>
                    <small>
                      {entry.title}
                      {entry.feedback ? ` · “${entry.feedback}”` : ''}
                    </small>
                  </div>
                  <span className="nowrap">
                    {entry.absent ? 'Absent' : `${entry.mark}/${entry.maxMark}`} <SymbolPill symbol={entry.symbol} percentage={entry.absent ? null : entry.percentage} />
                  </span>
                </li>
              ))}
            </ul>
          )}
          <button type="button" className="button button--ghost button--small" onClick={() => onOpen(resultsSection)}>
            See all results
          </button>
        </section>
        <section className="card">
          <h2>Due soon</h2>
          {upcoming.length === 0 ? (
            <p className="muted">Nothing due.</p>
          ) : (
            <ul className="queue">
              {upcoming.map((activity) => (
                <li key={activity.id}>
                  <div>
                    <strong>{activity.title}</strong>
                    <small>
                      {activity.subject} · {activity.type}
                    </small>
                  </div>
                  <span className="muted small">{formatDate(activity.dueDate)}</span>
                </li>
              ))}
            </ul>
          )}
          <h3 className="family-subhead">Coming tests</h3>
          {comingTests.length === 0 ? (
            <p className="muted">No test dates yet.</p>
          ) : (
            <ul className="queue">
              {comingTests.map((test) => (
                <li key={test.id}>
                  <div>
                    <strong>{test.title}</strong>
                    <small>
                      {test.subject} · out of {test.out}
                    </small>
                  </div>
                  <span className="muted small">{formatDate(`${test.date}T12:00:00`)}</span>
                </li>
              ))}
            </ul>
          )}
          <h3 className="family-subhead">Latest notices</h3>
          <NoticeBoard classIds={learner.classId ? [learner.classId] : []} maxItems={3} />
        </section>
      </div>

      <section className="card">
        <h2>Timetable</h2>
        {learner.classId ? <TimetableViewer classId={learner.classId} compact learnerSubjects={learner.subjects} /> : <p className="muted">No class recorded yet.</p>}
      </section>
    </div>
  );
}

export function LrcUpdates() {
  const [notices, setNotices] = useState(null);
  const [members, setMembers] = useState([]);
  useEffect(() => lms.subscribePublicNotices((list) => setNotices(list.filter((notice) => notice.category === 'LRC')), () => setNotices([])), []);
  useEffect(() => lms.subscribeLrc(setMembers, () => setMembers([])), []);
  return (
    <div className="stack">
      {notices === null ? (
        <Spinner label="Loading" />
      ) : notices.length === 0 ? (
        <p className="muted">No LRC announcements yet.</p>
      ) : (
        <ul className="notice-list notice-list--compact">
          {notices.map((notice) => (
            <li key={notice.id} className="notice-card">
<div>
              <h3>{notice.title}</h3>
              <p className="notice-card__body">{notice.body}</p>
              <small className="muted">{timeAgo(notice.createdAt)}</small>
</div>
</li>
          ))}
        </ul>
      )}
      {members.length > 0 && (
        <>
          <h3>Learner representatives</h3>
          <ul className="media-list">
            {members.map((member) => (
              <li key={member.id}>
                <div>
                  <strong>{member.name}</strong>
                  <small>{(member.portfolios || []).join(', ') || member.portfolio}</small>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/** Results: the approved term reports, and the marks of single tests and tasks. */
export function Results({ learner, entries }) {
  const [view, setView] = useState('terms');
  return (
    <div className="stack">
      <Tabs
        label="Results"
        active={view}
        onChange={setView}
        tabs={[
          { id: 'terms', label: 'Term reports' },
          { id: 'tests', label: 'Tests and tasks' }
        ]}
      />
      {view === 'terms' ? <TermReports learner={learner} /> : <TestSeriesLogView learnerId={learner.id} learnerName={learner.fullName} className={learner.className} entries={entries} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Live data used by both portals
// ---------------------------------------------------------------------------

/** Every activity meant for the learner, live: class activities plus subject group activities. */
export function useLearnerActivities(learner) {
  const [activities, setActivities] = useState([]);
  const learnerKey = learner ? `${learner.id}|${learner.classId}|${(learner.subjectIds || []).join(',')}` : '';
  useEffect(() => {
    if (!learner) {
      setActivities([]);
      return undefined;
    }
    return lms.subscribeLearnerActivities(learner, setActivities, () => setActivities([]));
  }, [learnerKey]);
  return activities;
}

/**
 * Teachers the learner (or their parent) can message: the class teacher and every teacher who
 * set the learner an activity. With includeHostel, the hostel staff are added for boarders.
 */
export function teacherContacts({ learner, activities, classes, staff, includeHostel }) {
  if (!learner) return [];
  const list = new Map();
  const classRecord = classes.find((item) => item.id === learner.classId);
  if (classRecord && classRecord.classTeacherUid) {
    list.set(classRecord.classTeacherUid, {
      uid: classRecord.classTeacherUid,
      name: classRecord.classTeacherName || 'Class teacher',
      role: 'teacher',
      context: `Class teacher, ${classRecord.name}`
    });
  }
  activities.forEach((activity) => {
    if (!activity.teacherId) return;
    const existing = list.get(activity.teacherId);
    if (existing && existing.context.includes(activity.subject)) return;
    list.set(activity.teacherId, {
      uid: activity.teacherId,
      name: activity.teacherName,
      role: 'teacher',
      context: existing ? `${existing.context}, ${activity.subject}` : `${activity.subject} teacher (${learner.fullName})`
    });
  });
  if (includeHostel && learner.boarder) {
    staff
      .filter((person) => person.staffType === 'hostel' && person.uid && !list.has(person.uid))
      .forEach((person) => {
        list.set(person.uid, { uid: person.uid, name: person.displayName, role: 'hostel', context: `${person.position || 'Hostel staff'} (hostel)` });
      });
  }
  // after the own teachers: the principal, the office and the other staff
  staff
    .filter((person) => person.uid && !list.has(person.uid))
    .forEach((person) => {
      list.set(person.uid, { uid: person.uid, name: person.displayName, role: person.staffType === 'hostel' ? 'hostel' : 'teacher', context: person.position || 'Staff' });
    });
  return [...list.values()];
}

/** The class timetable with the learner's own lessons picked out of elective blocks. */
export function LearnerTimetable({ learner }) {
  return (
    <section className="card">
      {learner.classId ? <TimetableViewer classId={learner.classId} learnerSubjects={learner.subjects} /> : <p className="muted">No class recorded yet.</p>}
      {learner.subjects && learner.subjects.length > 0 && (
        <p className="muted small">
          Subjects: {learner.subjects.join(', ')}. Where several lessons run at the same time (an elective block), press the lesson to see which one is {`${firstName(learner.fullName)}'s`}.
        </p>
      )}
    </section>
  );
}
