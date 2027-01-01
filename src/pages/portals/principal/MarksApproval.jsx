import React, { useEffect, useState } from 'react';
import { Alert, EmptyState, Field, Modal, Spinner, SymbolPill, Tabs } from '../../../components/ui.jsx';
import HubFrame from '../../../components/HubFrame.jsx';
import { friendlyAuthError } from '../../../services/authService.js';
import { lms } from '../../../services/lmsService.js';
import { timeAgo } from '../../../utils/exportHelper.js';

/** Tasks and tests (Activities & grading) with marks that the families cannot see yet. */
export const waitingActivities = (activities) =>
  activities.filter((activity) => activity.lastGradedAt && activity.lastGradedAt > Math.max(activity.releasedAt || 0, activity.reviewedAt || 0)).sort((a, b) => a.lastGradedAt - b.lastGradedAt);

function ActivityMarks({ activity, actor, onClose }) {
  const [grades, setGrades] = useState(null);
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => lms.subscribeActivityGrades(activity.id, (list) => setGrades([...list].sort((a, b) => String(a.learnerName).localeCompare(String(b.learnerName)))), () => setGrades([])), [activity.id]);

  const run = async (work) => {
    setBusy(true);
    setProblem('');
    try {
      await work();
      onClose();
    } catch (error) {
      setProblem(friendlyAuthError(error));
    } finally {
      setBusy(false);
    }
  };
  const marked = (grades || []).filter((grade) => !grade.absent && grade.percentage !== null);
  const average = marked.length ? Math.round(marked.reduce((total, grade) => total + grade.percentage, 0) / marked.length) : null;

  return (
    <Modal title={`${activity.subject}: ${activity.title}`} open onClose={onClose} wide>
      <p className="muted">
        {activity.className} · {activity.type} out of {activity.maxMark} · {activity.teacherName}
        {average !== null ? ` · average ${average}%` : ''}
      </p>
      <Alert tone="error" onDismiss={() => setProblem('')}>
        {problem}
      </Alert>
      {grades === null ? (
        <Spinner label="Loading marks" />
      ) : (
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Learner</th>
                <th>Mark</th>
                <th>%</th>
                <th>Feedback</th>
                <th>Families</th>
              </tr>
            </thead>
            <tbody>
              {grades.map((grade) => (
                <tr key={grade.id}>
                  <td>{grade.learnerName}</td>
                  <td className="nowrap">{grade.absent ? 'Absent' : `${grade.mark} / ${grade.maxMark}`}</td>
                  <td className="nowrap">
                    {grade.absent ? '' : `${grade.percentage}%`} <SymbolPill symbol={grade.symbol} percentage={grade.absent ? null : grade.percentage} />
                  </td>
                  <td>{grade.feedback}</td>
                  <td>{grade.released ? 'See it' : 'Not yet'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="form-grid approval-actions">
        <Field label="Note to the teacher" hint="Only needed when you send the marks back.">
          <textarea rows={2} maxLength={400} value={note} onChange={(event) => setNote(event.target.value)} />
        </Field>
        <div className="button-row">
          <button type="button" className="button" disabled={busy || !grades || !grades.length} onClick={() => run(() => lms.approveActivityMarks(activity, grades, actor))}>
            {busy ? 'Saving…' : 'Approve these marks'}
          </button>
          <button type="button" className="button button--ghost" disabled={busy || !note.trim()} onClick={() => run(() => lms.returnActivityMarks(activity, note.trim(), actor))}>
            Send back
          </button>
        </div>
      </div>
    </Modal>
  );
}

export default function MarksApproval({ activities, sheets, actor, page }) {
  const waiting = waitingActivities(activities);
  const [tab, setTab] = useState('sheets');
  const [open, setOpen] = useState(null);

  return (
    <div className="stack">
      <Tabs
        label="Kinds of marks"
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'sheets', label: 'Record sheets by term', badge: sheets.length },
          { id: 'tasks', label: 'Tests and tasks', badge: waiting.length }
        ]}
      />
      {tab === 'sheets' && <HubFrame page={page && page.startsWith('approvals') ? page : 'approvals'} title="Record sheets to approve" />}
      {tab === 'tasks' &&
        (waiting.length === 0 ? (
          <EmptyState title="Nothing is waiting">When a teacher saves marks under Activities &amp; grading, they appear here.</EmptyState>
        ) : (
          <section className="card">
            <p className="muted">Learners and parents see these marks only after you approve them.</p>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Test or task</th>
                    <th>Class</th>
                    <th>Teacher</th>
                    <th>Last mark saved</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {waiting.map((activity) => (
                    <tr key={activity.id}>
                      <td>
                        <strong>{activity.title}</strong>
                        <small className="block muted">
                          {activity.subject} · {activity.type}
                        </small>
                      </td>
                      <td>{activity.className}</td>
                      <td>{activity.teacherName}</td>
                      <td className="nowrap">{timeAgo(activity.lastGradedAt)}</td>
                      <td>
                        <button type="button" className="button button--small" onClick={() => setOpen(activity)}>
                          Look and approve
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))}
      {open && <ActivityMarks activity={open} actor={actor} onClose={() => setOpen(null)} />}
    </div>
  );
}
