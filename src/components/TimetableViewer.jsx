import React, { useEffect, useMemo, useState } from 'react';
import { lms, WEEK_DAYS, SUBJECTS, cycleDayFor } from '../services/lmsService.js';
import { EmptyState, Spinner, Alert, Modal, Field } from './ui.jsx';
import Icon, { subjectIcon } from './Icon.jsx';
import Sign from './Sign.jsx';
import { departmentOf } from '../services/roles.js';
import { shownName } from '../services/names.js';

export const DEFAULT_PERIODS = [
  { id: 'p1', label: 'Period 1', start: '07:30', end: '08:10' },
  { id: 'p2', label: 'Period 2', start: '08:10', end: '08:50' },
  { id: 'p3', label: 'Period 3', start: '08:50', end: '09:30' },
  { id: 'p4', label: 'Period 4', start: '09:30', end: '10:10' },
  { id: 'brk', label: 'Break', start: '10:10', end: '10:40', isBreak: true },
  { id: 'p5', label: 'Period 5', start: '10:40', end: '11:20' },
  { id: 'p6', label: 'Period 6', start: '11:20', end: '12:00' },
  { id: 'p7', label: 'Period 7', start: '12:00', end: '12:40' },
  { id: 'p8', label: 'Period 8', start: '12:40', end: '13:20' }
];

/** The colour of a lesson is that of its department: science blue, social science and commerce gold, languages green, all others slate. */
const FAMILIES = { 'Mathematics and Natural Sciences': 'science', 'Social Science and Commerce': 'society', Languages: 'language' };
const FAMILY_NAMES = [['science', 'Mathematics and science'], ['language', 'Languages'], ['society', 'Social science and commerce'], ['skill', 'Other subjects']];
const mainSubject = (subject) => String(subject || '').split(' / ')[0];
const familyOf = (subject) => FAMILIES[departmentOf(mainSubject(subject))] || 'skill';

function timeText(period) {
  return period.start && period.end ? `${period.start}–${period.end}` : '';
}

function minutesOf(time) {
  if (!time) return Number.NaN;
  const [hours, minutes] = String(time).split(':').map(Number);
  return hours * 60 + minutes;
}

function emptyDays(dayOrder) {
  return dayOrder.reduce((days, day) => {
    days[day] = {};
    return days;
  }, {});
}

/** "D3" for "Day 3", "Mon" for "Monday" (day buttons on phones). */
function shortDay(day) {
  const cycle = String(day).match(/^Day (\d+)$/);
  return cycle ? `Day ${cycle[1]}` : String(day).slice(0, 3);
}

/** The lesson a learner actually attends in an elective block, when their subjects tell us. */
function personalOption(lesson, learnerSubjects) {
  if (!lesson || !lesson.options || !learnerSubjects || !learnerSubjects.length) return null;
  const mine = lesson.options.filter((option) => option.teacherSubject && learnerSubjects.includes(option.teacherSubject));
  return mine.length === 1 ? mine[0] : null;
}

/**
 * Interactive weekly class timetable, rendered from the JSON stored in timetables/{classId}
 * (typed in here, or imported from the school's timetabling PDF by services/timetableParser.js).
 *   classId            show this class (portals)
 *   allowClassPicker   show a class selector (public timetable page)
 *   editable + actor   let a class teacher or the principal edit and save the timetable
 *   timetable          show this timetable without loading or saving anything (PDF import preview,
 *                      or a teacher's own timetable from teacherTimetables/{uid})
 *   compact            hide the source line (dashboards)
 *   learnerSubjects    a learner's subjects: in an elective block, show the lesson they attend
 *
 * Days follow the timetable's own dayOrder, so the school's seven-day cycle (Day 1 to
 * Day 7) and Monday-to-Friday timetables both work. Today's cycle day comes from
 * config/schoolCycle.
 */
export default function TimetableViewer({
  classId: fixedClassId,
  allowClassPicker = false,
  editable = false,
  actor,
  timetable: previewTimetable,
  compact = false,
  learnerSubjects
}) {
  const previewMode = previewTimetable !== undefined;
  const [cycle, setCycle] = useState(null);
  const [classes, setClasses] = useState([]);
  const [selectedClassId, setSelectedClassId] = useState(fixedClassId || '');
  const [timetable, setTimetable] = useState(undefined);
  const [draft, setDraft] = useState(null);
  const [activeDay, setActiveDay] = useState('');
  const [detail, setDetail] = useState(null);
  const [editing, setEditing] = useState(null);
  const [message, setMessage] = useState('');
  const [problem, setProblem] = useState('');
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => lms.subscribeSchoolCycle(setCycle, () => setCycle(null)), []);

  useEffect(() => {
    if (previewMode || (!allowClassPicker && !editable)) return undefined;
    return lms.subscribeClasses((list) => {
      setClasses(list);
      setSelectedClassId((current) => current || fixedClassId || (list[0] && list[0].id) || '');
    });
  }, [allowClassPicker, editable, fixedClassId]);

  useEffect(() => {
    if (fixedClassId) setSelectedClassId(fixedClassId);
  }, [fixedClassId]);

  useEffect(() => {
    if (previewMode) {
      setTimetable(previewTimetable);
      return undefined;
    }
    if (!selectedClassId) {
      setTimetable(null);
      return undefined;
    }
    setTimetable(undefined);
    setDraft(null);
    return lms.subscribeTimetable(selectedClassId, setTimetable, () => setTimetable(null));
  }, [selectedClassId, previewMode, previewTimetable]);

  const source = draft || timetable;
  const isTeacherTimetable = Boolean(source && source.kind === 'teacher');
  const periods = (source && source.periods && source.periods.length ? source.periods : DEFAULT_PERIODS) || DEFAULT_PERIODS;
  const dayOrder = (source && source.dayOrder && source.dayOrder.length ? source.dayOrder : null) || (cycle && cycle.dayOrder && cycle.dayOrder.length ? cycle.dayOrder : WEEK_DAYS);
  const days = (source && source.days) || emptyDays(dayOrder);
  const selectedClass = classes.find((item) => item.id === selectedClassId);

  const todayName = cycleDayFor(now, { ...(cycle || {}), dayOrder });
  const shownDay = dayOrder.includes(activeDay) ? activeDay : dayOrder.includes(todayName) ? todayName : dayOrder[0];
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const currentPeriodId = useMemo(() => {
    const period = periods.find((item) => minutesOf(item.start) <= nowMinutes && nowMinutes < minutesOf(item.end));
    return period ? period.id : null;
  }, [periods, nowMinutes]);

  const startEditing = () => {
    setDraft({
      className: (selectedClass && selectedClass.name) || (timetable && timetable.className) || '',
      periods: periods.map((period) => ({ ...period })),
      days: JSON.parse(JSON.stringify(days)),
      dayOrder,
      source: (timetable && timetable.source) || null
    });
    setMessage('');
    setProblem('');
  };

  const saveDraft = async () => {
    setProblem('');
    try {
      await lms.saveTimetable(selectedClassId, draft, actor);
      setDraft(null);
      setMessage('Timetable saved. Learners and parents see the change immediately.');
    } catch (error) {
      setProblem(error.code === 'permission-denied' ? 'Only the class teacher or the principal can change this timetable.' : error.message);
    }
  };

  const updateLesson = (lesson) => {
    setDraft((current) => {
      const next = { ...current, days: { ...current.days, [editing.day]: { ...(current.days[editing.day] || {}) } } };
      if (lesson && lesson.subject) {
        next.days[editing.day][editing.periodId] = lesson;
      } else {
        delete next.days[editing.day][editing.periodId];
      }
      return next;
    });
    setEditing(null);
  };

  const renderCell = (day, period) => {
    const stored = days[day] && days[day][period.id];
    const mine = personalOption(stored, learnerSubjects);
    const lesson = mine ? { ...stored, subject: mine.teacherSubject, teacherName: mine.teacherName, room: mine.room } : stored;
    const isNow = day === todayName && period.id === currentPeriodId;
    const family = lesson ? familyOf(lesson.subject) : '';
    const unmatched = lesson && lesson.matched === false;
    const title = lesson && (isTeacherTimetable ? (lesson.classes || []).join(', ') || lesson.subject : lesson.subject);
    const content = lesson ? (
      <>
        <span className="tt-cell__head">
          <span className="tt-cell__sign" aria-hidden="true"><Icon name={lesson.subject === 'Elective block' ? 'list-checks' : subjectIcon(mainSubject(lesson.subject))} size={16} /></span>
          <span className="tt-cell__subject">{title}</span>
        </span>
        {(isTeacherTimetable ? title !== lesson.subject && lesson.subject : lesson.teacherName) && <span className="tt-cell__more">{isTeacherTimetable ? lesson.subject : shownName(lesson.teacherName)}</span>}
        {lesson.room && <span className="tt-cell__more">{lesson.room}</span>}
        {!isTeacherTimetable && stored.options && !mine && stored.options.length > 2 && <span className="tt-cell__more">{stored.options.length} options</span>}
        {isNow && <span className="tt-cell__now">Now</span>}
        {previewMode && unmatched && !isTeacherTimetable && <span className="tt-cell__flag">Check subject</span>}
      </>
    ) : (
      <span className="tt-cell__free">{draft ? 'Add' : 'Free'}</span>
    );
    return (
      <td
        key={`${day}-${period.id}`}
        data-day={day}
        className={`tt-cell ${lesson ? `tt-cell--lesson is-${family}` : 'tt-cell--free'} ${day === todayName ? 'is-today' : ''} ${isNow ? 'is-now' : ''} ${day === shownDay ? 'is-active-day' : ''} ${previewMode && unmatched ? 'tt-cell--unmatched' : ''} ${lesson && lesson.span > 1 ? 'tt-cell--double' : ''}`}
        title={lesson && lesson.raw && lesson.raw !== lesson.subject ? `As printed: ${lesson.raw}` : undefined}
      >
        <button
          type="button"
          onClick={() => (draft ? setEditing({ day, periodId: period.id, lesson: stored || null }) : stored && setDetail({ day, period, lesson: stored, mine }))}
          disabled={!draft && !lesson}
          aria-label={lesson ? `${day} ${period.label}: ${lesson.subject}` : `${day} ${period.label}: free`}
        >
          {content}
        </button>
      </td>
    );
  };

  return (
    <div className="timetable">
      <div className={`timetable__toolbar ${compact ? 'timetable__toolbar--compact' : ''}`}>
        {!previewMode && (allowClassPicker || editable) && classes.length > 0 && (
          <ClassPicker classes={classes} value={selectedClassId} onChange={setSelectedClassId} disabled={Boolean(draft)} />
        )}
        <div className="timetable__days" role="group" aria-label="Choose day (mobile)">
          {dayOrder.map((day) => (
            <button key={day} type="button" className={`chip ${shownDay === day ? 'is-active' : ''}`} onClick={() => setActiveDay(day)}>
              {shortDay(day)}
            </button>
          ))}
        </div>
        {!previewMode && editable && selectedClassId && !draft && (
          <button type="button" className="button button--small" onClick={startEditing}>
            Edit timetable
          </button>
        )}
        {draft && (
          <div className="button-row">
            <button type="button" className="button button--small" onClick={saveDraft}>
              Save timetable
            </button>
            <button type="button" className="button button--ghost button--small" onClick={() => setDraft(null)}>
              Cancel
            </button>
          </div>
        )}
      </div>

      <Alert tone="success" onDismiss={() => setMessage('')}>
        {message}
      </Alert>
      <Alert tone="error" onDismiss={() => setProblem('')}>
        {problem}
      </Alert>

      {timetable === undefined && (selectedClassId || previewMode) ? (
        <Spinner label="Loading timetable" />
      ) : !selectedClassId && !previewMode ? (
        <EmptyState title="No classes yet">Classes are added by the principal's office.</EmptyState>
      ) : !timetable && !draft ? (
        <EmptyState
          title="This timetable has not been published yet"
          action={
            editable ? (
              <button type="button" className="button button--small" onClick={startEditing}>
                Create the timetable
              </button>
            ) : null
          }
        >
          Please check again soon.
        </EmptyState>
      ) : (
        <>
          {draft && (
            <details className="period-editor">
              <summary>Edit period times</summary>
              <div className="period-editor__grid">
                {draft.periods.map((period, position) => (
                  <div key={period.id} className="period-editor__row">
                    <input
                      aria-label="Period name"
                      value={period.label}
                      onChange={(event) =>
                        setDraft((current) => {
                          const next = current.periods.map((item) => ({ ...item }));
                          next[position].label = event.target.value;
                          return { ...current, periods: next };
                        })
                      }
                    />
                    <input
                      type="time"
                      aria-label="Start time"
                      value={period.start}
                      onChange={(event) =>
                        setDraft((current) => {
                          const next = current.periods.map((item) => ({ ...item }));
                          next[position].start = event.target.value;
                          return { ...current, periods: next };
                        })
                      }
                    />
                    <input
                      type="time"
                      aria-label="End time"
                      value={period.end}
                      onChange={(event) =>
                        setDraft((current) => {
                          const next = current.periods.map((item) => ({ ...item }));
                          next[position].end = event.target.value;
                          return { ...current, periods: next };
                        })
                      }
                    />
                    <label className="checkbox">
                      <input
                        type="checkbox"
                        checked={Boolean(period.isBreak)}
                        onChange={(event) =>
                          setDraft((current) => {
                            const next = current.periods.map((item) => ({ ...item }));
                            next[position].isBreak = event.target.checked;
                            return { ...current, periods: next };
                          })
                        }
                      />
                      Break
                    </label>
                  </div>
                ))}
              </div>
            </details>
          )}
          {!draft && !previewMode && dayOrder.includes(todayName) && <TodayLine day={todayName} lessons={days[todayName] || {}} periods={periods} minutes={nowMinutes} ofTeacher={isTeacherTimetable} learnerSubjects={learnerSubjects} />}
          <div className="table-scroll">
            <table className="tt-table" data-active-day={shownDay}>
              <colgroup>
                <col className="tt-col--time" />
                {dayOrder.map((day) => <col key={day} />)}
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">Time</th>
                  {dayOrder.map((day) => (
                    <th key={day} scope="col" className={`${day === todayName ? 'is-today' : ''} ${day === shownDay ? 'is-active-day' : ''}`}>
                      <span className="tt-day">{day}{day === todayName && <small>Today</small>}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {periods.map((period) => (
                  <tr key={period.id} className={period.isBreak ? 'tt-row--break' : ''}>
                    <th scope="row" className="tt-time">
                      <span>{period.label}</span>
                      {timeText(period) && <small>{timeText(period)}</small>}
                    </th>
                    {period.isBreak ? (
                      <td colSpan={dayOrder.length} className="tt-cell tt-cell--break">
                        <span><Icon name="sun" size={20} />{period.label}</span>
                      </td>
                    ) : (
                      dayOrder.map((day) => renderCell(day, period))
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!compact && !draft && <Families days={days} />}
          {!previewMode && !compact && timetable && !draft && <TimetableSource timetable={timetable} />}
        </>
      )}

      <Modal
        open={Boolean(detail)}
        title={detail ? (detail.mine ? detail.mine.teacherSubject : isTeacherTimetable ? (detail.lesson.classes || []).join(', ') : detail.lesson.subject) : ''}
        onClose={() => setDetail(null)}
      >
        {detail && (
          <dl className="detail-list">
            <dt>When</dt>
            <dd>
              {detail.day}, {detail.period.label}
              {timeText(detail.period) ? ` (${timeText(detail.period)})` : ''}
              {detail.lesson.span > 1 ? ` · double lesson (${detail.lesson.part} of ${detail.lesson.span})` : ''}
            </dd>
            {isTeacherTimetable ? (
              <>
                <dt>Subject</dt>
                <dd>
                  {(detail.lesson.subjects || []).length ? detail.lesson.subjects.join(', ') : detail.lesson.subject}
                  {detail.lesson.code ? <small className="block muted">Code on the timetable: {detail.lesson.code}</small> : null}
                </dd>
                <dt>Classes</dt>
                <dd>{(detail.lesson.classes || []).join(', ')}</dd>
              </>
            ) : detail.lesson.options ? (
              <>
                <dt>{detail.lesson.subject === 'Elective block' ? 'Elective block' : 'Lessons at this time'}</dt>
                <dd>
                  <ul className="plain-list">
                    {detail.lesson.options.map((option) => (
                      <li key={`${option.teacherName}-${option.code}`} className={detail.mine === option ? 'is-mine' : ''}>
                        <strong>{option.teacherSubject || (option.subject === 'Elective block' ? 'Subject not recorded' : option.subject)}</strong> · {shownName(option.teacherName)}
                        {option.room ? ` · ${option.room}` : ''}
                        {detail.mine === option ? ' (your lesson)' : ''}
                      </li>
                    ))}
                  </ul>
                  {detail.lesson.code && <small className="block muted">Code on the timetable: {detail.lesson.code}</small>}
                  {detail.lesson.options.some((option) => !option.teacherSubject && option.subject === 'Elective block') && (
                    <small className="block muted">A teacher's subject shows here once their portal account lists the subjects they teach.</small>
                  )}
                </dd>
              </>
            ) : (
              <>
                {detail.lesson.subjects && detail.lesson.subjects.length > 1 && (
                  <>
                    <dt>Subjects</dt>
                    <dd>{detail.lesson.subjects.join(', ')}</dd>
                  </>
                )}
                <dt>Teacher</dt>
                <dd>{shownName(detail.lesson.teacherName) || 'Not specified'}</dd>
              </>
            )}
            <dt>Venue</dt>
            <dd>{(detail.mine && detail.mine.room) || detail.lesson.room || (detail.lesson.code !== undefined ? 'Not shown on the timetable' : 'Class room')}</dd>
            {detail.lesson.note && (
              <>
                <dt>Note</dt>
                <dd>{detail.lesson.note}</dd>
              </>
            )}
          </dl>
        )}
      </Modal>

      <LessonEditor editing={editing} onCancel={() => setEditing(null)} onSave={updateLesson} />
    </div>
  );
}

/** First the grade, then the class: two taps instead of a long list. */
function ClassPicker({ classes, value, onChange, disabled }) {
  const grades = [...new Set(classes.map((item) => String(item.grade)))];
  const chosen = classes.find((item) => item.id === value);
  const grade = String(chosen?.grade ?? grades[0]);
  const nameOf = (item) => (classes.filter((other) => String(other.grade) === item).length === 1 ? classes.find((other) => String(other.grade) === item).name : Number(item) === 12 ? 'AS' : `Grade ${item}`);
  const group = classes.filter((item) => String(item.grade) === grade);
  const few = classes.length <= 6;
  return (
    <div className="class-picker" role="group" aria-label="Choose a class">
      {!few && (
        <div className="class-picker__row">
          {grades.map((item) => (
            <button key={item} type="button" className={`chip ${item === grade ? 'is-active' : ''}`} aria-pressed={item === grade} disabled={disabled} onClick={() => onChange(classes.find((other) => String(other.grade) === item).id)}>{nameOf(item)}</button>
          ))}
        </div>
      )}
      {(few || group.length > 1) && (
        <div className="class-picker__row class-picker__row--small">
          {(few ? classes : group).map((item) => (
            <button key={item.id} type="button" className={`class-shield ${item.id === value ? 'is-active' : ''}`} aria-pressed={item.id === value} aria-label={`Class ${item.name}`} disabled={disabled} onClick={() => onChange(item.id)}><span>{item.name}</span></button>
          ))}
        </div>
      )}
    </div>
  );
}

/** What is on now, and what comes next. */
function TodayLine({ day, lessons, periods, minutes, ofTeacher, learnerSubjects }) {
  const plan = periods.filter((period) => !Number.isNaN(minutesOf(period.start))).map((period) => ({ period, lesson: lessons[period.id] && (personalOption(lessons[period.id], learnerSubjects) || lessons[period.id]) }));
  if (!plan.some((item) => item.lesson)) return null;
  const say = (lesson) => (ofTeacher ? [(lesson.classes || []).join(', '), lesson.subject].filter(Boolean).join(', ') : lesson.teacherSubject || lesson.subject);
  const at = plan.findIndex((item) => minutesOf(item.period.start) <= minutes && minutes < minutesOf(item.period.end));
  const next = plan.find((item) => item.lesson && minutesOf(item.period.start) > minutes);
  const now = at >= 0 ? plan[at] : null;
  const over = !now && !next;
  return (
    <p className="today-line">
      <Sign icon={now?.lesson ? subjectIcon(mainSubject(now.lesson.subject)) : 'clock'} size={38} tone="gold" />
      <span>
        <strong>Today is {day}.</strong>{' '}
        {over && 'The lessons of today are over.'}
        {now && (now.lesson ? `Now: ${say(now.lesson)}${now.lesson.room ? ` in ${now.lesson.room}` : ''}, until ${now.period.end}. ` : now.period.isBreak ? `Now: ${now.period.label.toLowerCase()}, until ${now.period.end}. ` : `Now: free, until ${now.period.end}. `)}
        {next && `${now ? 'Next' : 'The next lesson'}: ${say(next.lesson)} at ${next.period.start}.`}
      </span>
    </p>
  );
}

function Families({ days }) {
  const used = new Set(Object.values(days || {}).flatMap((cells) => Object.values(cells || {})).filter((cell) => cell?.subject).map((cell) => familyOf(cell.subject)));
  if (used.size < 2) return null;
  return (
    <ul className="tt-families" aria-label="Colours">
      {FAMILY_NAMES.filter(([id]) => used.has(id)).map(([id, name]) => <li key={id} className={`is-${id}`}>{name}</li>)}
    </ul>
  );
}

/** "Imported from timetable.pdf (page 3)" with a link to the original PDF, or who last edited the timetable. */
function TimetableSource({ timetable }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const source = timetable.source || {};

  const download = async () => {
    setBusy(true);
    setProblem('');
    try {
      const { blob, fileName } = await lms.downloadTimetablePdf(source.importId);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (error) {
      setProblem(error.message);
    } finally {
      setBusy(false);
    }
  };

  if (source.type === 'pdf' && source.importId) {
    return (
      <div className="timetable__source">
        <p className="muted small">
          Imported from <strong>{source.fileName}</strong>
          {source.pageNumber ? ` (page ${source.pageNumber})` : ''}
          {source.editedAfterImport && timetable.updatedByName ? `, then edited by ${timetable.updatedByName}` : timetable.updatedByName ? ` by ${timetable.updatedByName}` : ''}.
        </p>
        <button type="button" className="button button--ghost button--small" onClick={download} disabled={busy}>
          {busy ? 'Preparing…' : 'Download original PDF'}
        </button>
        {problem && <p className="field__error small">{problem}</p>}
      </div>
    );
  }
  return timetable.updatedByName ? <p className="muted small">Last updated by {timetable.updatedByName}.</p> : null;
}

const LESSON_SUBJECTS = [...SUBJECTS, 'Physical Education', 'Arts', 'Religious and Moral Education', 'Study period'];

function LessonEditor({ editing, onCancel, onSave }) {
  const [subject, setSubject] = useState('');
  const [teacherName, setTeacherName] = useState('');
  const [room, setRoom] = useState('');

  useEffect(() => {
    if (editing) {
      setSubject((editing.lesson && editing.lesson.subject) || '');
      setTeacherName((editing.lesson && editing.lesson.teacherName) || '');
      setRoom((editing.lesson && editing.lesson.room) || '');
    }
  }, [editing]);

  return (
    <Modal open={Boolean(editing)} title={editing ? `${editing.day} lesson` : ''} onClose={onCancel}>
      <form
        className="form-grid"
        onSubmit={(event) => {
          event.preventDefault();
          onSave(subject ? { subject, teacherName: teacherName.trim(), room: room.trim() } : null);
        }}
      >
        <Field label="Subject" hint="Choose “Free period” to clear this slot.">
          <select value={subject} onChange={(event) => setSubject(event.target.value)}>
            <option value="">Free period</option>
            {SUBJECTS.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
            <option value="Physical Education">Physical Education</option>
            <option value="Arts">Arts</option>
            <option value="Religious and Moral Education">Religious and Moral Education</option>
            <option value="Study period">Study period</option>
            {editing && editing.lesson && editing.lesson.subject && !LESSON_SUBJECTS.includes(editing.lesson.subject) && (
              <option value={editing.lesson.subject}>{editing.lesson.subject} (as printed)</option>
            )}
          </select>
        </Field>
        <Field label="Teacher">
          <input value={teacherName} onChange={(event) => setTeacherName(event.target.value)} placeholder="e.g. Ms Ekandjo" />
        </Field>
        <Field label="Venue">
          <input value={room} onChange={(event) => setRoom(event.target.value)} placeholder="e.g. Lab 2" />
        </Field>
        <div className="button-row">
          <button type="submit" className="button">
            Apply
          </button>
          <button type="button" className="button button--ghost" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
    </Modal>
  );
}
