import React, { useEffect, useMemo, useState } from 'react';
import { Alert, EmptyState } from '../../../components/ui.jsx';
import { friendlyAuthError } from '../../../services/authService.js';
import { lms, GRADES, SUBJECTS, gradeLabel, subjectGroupId, subjectGroupLabel } from '../../../services/lmsService.js';

/**
 * Subject groups: which learners take a subject.
 *
 * Teachers allocate learners for the subjects they teach. Choose a grade and a subject, then
 * either tick "Whole class" for a class where every learner takes it (for example all of 10A),
 * or tick individual learners from any class (for example four 8A learners who take
 * Agriculture with 8C). Activities set for the subject group reach exactly these learners.
 *
 *   allowedSubjects  limit the subject list (a teacher's own subjects); empty means all subjects
 */
export default function SubjectGroupsManager({ learners, classes, actor, allowedSubjects = [], intro }) {
  const subjects = allowedSubjects.length ? SUBJECTS.filter((name) => allowedSubjects.includes(name)) : SUBJECTS;
  const gradesInUse = useMemo(() => {
    const used = new Set(classes.map((item) => Number(item.grade)));
    return GRADES.filter((grade) => used.has(grade));
  }, [classes]);
  const [grade, setGrade] = useState(gradesInUse[0] || 8);
  const [subject, setSubject] = useState(subjects[0] || 'Agriculture');
  const [selected, setSelected] = useState(new Set());
  const [wholeClasses, setWholeClasses] = useState(new Set());
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (gradesInUse.length && !gradesInUse.includes(Number(grade))) setGrade(gradesInUse[0]);
  }, [gradesInUse.join('|')]);
  useEffect(() => {
    if (subjects.length && !subjects.includes(subject)) setSubject(subjects[0]);
  }, [subjects.join('|')]);

  const groupId = subjectGroupId(grade, subject);
  const gradeClasses = useMemo(
    () => classes.filter((item) => Number(item.grade) === Number(grade)).sort((a, b) => String(a.name).localeCompare(String(b.name), undefined, { numeric: true })),
    [classes, grade]
  );
  const gradeLearners = useMemo(
    () =>
      learners
        .filter((learner) => Number(learner.grade) === Number(grade))
        .sort((a, b) => String(a.className).localeCompare(String(b.className)) || String(a.fullName).localeCompare(String(b.fullName))),
    [learners, grade]
  );
  const members = useMemo(() => new Set(gradeLearners.filter((learner) => (learner.subjectIds || []).includes(groupId)).map((learner) => learner.id)), [gradeLearners, groupId]);
  const savedWholeClasses = useMemo(() => new Set(gradeClasses.filter((item) => (item.subjects || []).includes(subject)).map((item) => item.id)), [gradeClasses, subject]);

  // Start from what is saved whenever the group or the saved data changes.
  useEffect(() => {
    setSelected(new Set(members));
  }, [groupId, [...members].sort().join('|')]);
  useEffect(() => {
    setWholeClasses(new Set(savedWholeClasses));
  }, [groupId, [...savedWholeClasses].sort().join('|')]);

  const learnersOfClass = (classId) => gradeLearners.filter((learner) => learner.classId === classId);
  // Learners in a whole class count as ticked.
  const isTicked = (learner) => selected.has(learner.id) || wholeClasses.has(learner.classId);

  const toAdd = gradeLearners.filter((learner) => isTicked(learner) && !members.has(learner.id));
  const toRemove = gradeLearners.filter((learner) => !isTicked(learner) && members.has(learner.id));
  const classesOn = gradeClasses.filter((item) => wholeClasses.has(item.id) && !savedWholeClasses.has(item.id));
  const classesOff = gradeClasses.filter((item) => !wholeClasses.has(item.id) && savedWholeClasses.has(item.id));
  const changed = toAdd.length + toRemove.length + classesOn.length + classesOff.length > 0;
  const tickedCount = gradeLearners.filter(isTicked).length;

  const matchesSearch = (learner) => !search.trim() || `${learner.fullName} ${learner.admissionNo || ''}`.toLowerCase().includes(search.trim().toLowerCase());

  const toggleLearner = (learnerId, checked) =>
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(learnerId);
      else next.delete(learnerId);
      return next;
    });

  const toggleWholeClass = (classRecord, checked) => {
    setWholeClasses((current) => {
      const next = new Set(current);
      if (checked) next.add(classRecord.id);
      else next.delete(classRecord.id);
      return next;
    });
    // Turning "whole class" off keeps the learners ticked individually, so the teacher can untick the few who do not take it.
    if (!checked) {
      setSelected((current) => {
        const next = new Set(current);
        learnersOfClass(classRecord.id).forEach((learner) => next.add(learner.id));
        return next;
      });
    }
  };

  const save = async () => {
    setBusy(true);
    setProblem('');
    setMessage('');
    try {
      await lms.setSubjectGroupMembers({ grade: Number(grade), subject, addLearners: toAdd, removeLearners: toRemove, classesOn, classesOff }, actor);
      setMessage(`${subjectGroupLabel(grade, subject)} saved: ${toAdd.length} learner(s) added, ${toRemove.length} removed. Activities for this group reach these learners now.`);
    } catch (error) {
      setProblem(friendlyAuthError(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card stack">
      <div>
        <h2>Subject groups</h2>
        <p className="muted">
          {intro ||
            'Choose a grade and a subject, then show who takes it: tick “Whole class” where every learner in the class takes the subject, or tick individual learners from any class. Activities you set for the subject group reach exactly these learners.'}
        </p>
      </div>

      <div className="toolbar">
        <label className="inline-field">
          <span>Grade</span>
          <select value={grade} onChange={(event) => setGrade(Number(event.target.value))}>
            {(gradesInUse.length ? gradesInUse : GRADES).map((value) => (
              <option key={value} value={value}>
                {gradeLabel(value)}
              </option>
            ))}
          </select>
        </label>
        <label className="inline-field">
          <span>Subject</span>
          <select value={subject} onChange={(event) => setSubject(event.target.value)}>
            {subjects.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <input type="search" placeholder="Search by name or admission number" value={search} onChange={(event) => setSearch(event.target.value)} aria-label="Search learners" />
      </div>

      <Alert tone="success" onDismiss={() => setMessage('')}>
        {message}
      </Alert>
      <Alert tone="error" onDismiss={() => setProblem('')}>
        {problem}
      </Alert>

      <p>
        <strong>{subjectGroupLabel(grade, subject)}</strong>: {tickedCount} learner(s)
        {changed ? ` · ${toAdd.length} to add, ${toRemove.length} to remove (not saved yet)` : ''}
      </p>

      {gradeClasses.length === 0 ? (
        <EmptyState title={`No ${gradeLabel(grade)} classes`}>Classes are set up by the school office.</EmptyState>
      ) : (
        <div className="subject-group-classes">
          {gradeClasses.map((classRecord) => {
            const list = learnersOfClass(classRecord.id);
            const whole = wholeClasses.has(classRecord.id);
            const ticked = list.filter(isTicked).length;
            const visible = list.filter(matchesSearch);
            return (
              <fieldset key={classRecord.id} className={`subject-group-class ${whole ? 'is-whole' : ''}`}>
                <legend>
                  {classRecord.name} <small className="muted">({ticked} of {list.length})</small>
                </legend>
                <label className={`checkbox whole-class ${whole !== savedWholeClasses.has(classRecord.id) ? 'is-changed' : ''}`}>
                  <input type="checkbox" checked={whole} onChange={(event) => toggleWholeClass(classRecord, event.target.checked)} />
                  <strong>Whole class takes {subject}</strong>
                </label>
                {whole ? (
                  <p className="muted small">All {list.length} learner(s) in {classRecord.name}, including learners who join the class later.</p>
                ) : (
                  <>
                    {list.length === 0 && <p className="muted small">No learners in this class yet.</p>}
                    {visible.map((learner) => (
                      <label key={learner.id} className={`checkbox ${members.has(learner.id) !== isTicked(learner) ? 'is-changed' : ''}`}>
                        <input type="checkbox" checked={isTicked(learner)} onChange={(event) => toggleLearner(learner.id, event.target.checked)} />
                        {learner.fullName}
                        {learner.admissionNo && <small className="muted"> {learner.admissionNo}</small>}
                      </label>
                    ))}
                  </>
                )}
              </fieldset>
            );
          })}
        </div>
      )}

      <div className="button-row">
        <button type="button" className="button" onClick={save} disabled={busy || !changed}>
          {busy ? 'Saving…' : 'Save subject group'}
        </button>
        {changed && (
          <button
            type="button"
            className="button button--ghost"
            onClick={() => {
              setSelected(new Set(members));
              setWholeClasses(new Set(savedWholeClasses));
            }}
            disabled={busy}
          >
            Undo changes
          </button>
        )}
      </div>
    </section>
  );
}
