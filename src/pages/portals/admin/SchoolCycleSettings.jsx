import React, { useEffect, useState } from 'react';
import { Alert } from '../../../components/ui.jsx';
import { friendlyAuthError } from '../../../services/authService.js';
import { lms, cycleDayFor, WEEK_DAYS } from '../../../services/lmsService.js';
import { formatDate, todayIso } from '../../../utils/exportHelper.js';

const DEFAULT_CYCLE = ['Day 1', 'Day 2', 'Day 3', 'Day 4', 'Day 5', 'Day 6', 'Day 7'];

/** The next `count` school days (Monday to Friday) from today, with their cycle day. */
function upcomingDays(cycle, count) {
  const list = [];
  const cursor = new Date();
  while (list.length < count) {
    const label = cycleDayFor(cursor, cycle);
    if (label) list.push({ date: new Date(cursor), label });
    cursor.setDate(cursor.getDate() + 1);
  }
  return list;
}

/**
 * The school runs a rotating timetable cycle (Day 1 to Day 7) on school days. Setting
 * "Today is Day N" once lets every timetable highlight today's lessons; after a holiday
 * or a day the cycle did not move on, set it again.
 */
export default function SchoolCycleSettings({ actor }) {
  const [cycle, setCycle] = useState(undefined);
  const [choice, setChoice] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => lms.subscribeSchoolCycle(setCycle, () => setCycle(null)), []);

  const dayOrder = cycle && cycle.dayOrder && cycle.dayOrder.length ? cycle.dayOrder : DEFAULT_CYCLE;
  const usesWeekdays = dayOrder.every((day) => WEEK_DAYS.includes(day));
  const weekday = new Date().getDay();
  const isWeekend = weekday === 0 || weekday === 6;
  const today = cycle ? cycleDayFor(new Date(), { ...cycle, dayOrder }) : null;

  // Start the picker on today's cycle day once the saved cycle has loaded.
  useEffect(() => {
    if (cycle !== undefined) setChoice(today || dayOrder[0]);
  }, [cycle === undefined, today, dayOrder.join('|')]);

  if (usesWeekdays) return null;

  const save = async () => {
    setBusy(true);
    setProblem('');
    setMessage('');
    try {
      await lms.saveSchoolCycle({ dayOrder, anchorDate: todayIso(), anchorDay: choice }, actor);
      setMessage(`Saved. Today is ${choice}; the following school days count on from there.`);
    } catch (error) {
      setProblem(friendlyAuthError(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card stack">
      <div>
        <h2>School day cycle</h2>
        <p className="muted">
          The timetable runs {dayOrder[0]} to {dayOrder[dayOrder.length - 1]} on school days (Monday to Friday). Tell the portal which day today is; it counts on from
          there, so timetables show “Today is Day …” and highlight the current lesson. After a holiday, a sports day or any day the cycle does not move on, set it again.
        </p>
      </div>
      <Alert tone="success" onDismiss={() => setMessage('')}>
        {message}
      </Alert>
      <Alert tone="error" onDismiss={() => setProblem('')}>
        {problem}
      </Alert>
      <p>
        {cycle === undefined
          ? 'Loading…'
          : today
            ? `The portal shows today (${formatDate(new Date())}) as ${today}.`
            : isWeekend
              ? 'Today is a weekend.'
              : 'Not set yet: the portal does not know which cycle day today is.'}
      </p>
      {!isWeekend && (
        <div className="button-row">
          <label className="inline-field">
            <span>Today is</span>
            <select value={choice} onChange={(event) => setChoice(event.target.value)}>
              {dayOrder.map((day) => (
                <option key={day} value={day}>
                  {day}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="button button--small" onClick={save} disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        </div>
      )}
      {cycle && cycle.anchorDate && (
        <p className="muted small">
          Coming school days: {upcomingDays({ ...cycle, dayOrder }, 6).map((entry) => `${formatDate(entry.date)} ${entry.label}`).join(' · ')}
          {cycle.updatedByName ? ` · set by ${cycle.updatedByName}` : ''}
        </p>
      )}
    </section>
  );
}
