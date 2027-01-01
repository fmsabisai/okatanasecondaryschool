import React, { useEffect, useMemo, useState } from 'react';
import { Alert, ConfirmButton, EmptyState, Field, Spinner, StatCard, Tabs } from '../../../components/ui.jsx';
import { friendlyAuthError } from '../../../services/authService.js';
import { lms } from '../../../services/lmsService.js';
import { downloadCsv, formatDate, formatDateTime, todayIso } from '../../../utils/exportHelper.js';

/** The working pages of the Hostel Hub. The Principal's Hub shows the same pages. */

export const LEAVE_STATES = { requested: ['Asked', 'tag--ochre'], approved: ['Approved', 'tag--ok'], refused: ['Refused', 'tag--warn'], out: ['Out of the hostel', 'tag--ochre'], back: ['Back', 'tag--ok'], cancelled: ['Withdrawn', ''] };
export const LeaveTag = ({ state }) => <span className={`tag ${LEAVE_STATES[state]?.[1] || ''}`}>{LEAVE_STATES[state]?.[0] || state}</span>;
const shift = (iso, days) => {
  const date = new Date(`${iso}T12:00:00`);
  date.setDate(date.getDate() + days);
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
};
export const mondayOf = (iso) => shift(iso, -((new Date(`${iso}T12:00:00`).getDay() + 6) % 7));
const SIDES = { girls: 'Girls', boys: 'Boys' };
const sideOf = (learner) => (learner.gender === 'female' ? 'girls' : learner.gender === 'male' ? 'boys' : '');
const TIMES = [['morning', 'Morning'], ['study', 'Evening study'], ['night', 'Lights out']];

/** Runs an action and shows what went wrong. */
function useAction() {
  const [problem, setProblem] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (work, done = '') => {
    setBusy(true);
    setProblem('');
    setMessage('');
    try {
      await work();
      setMessage(done);
      return true;
    } catch (error) {
      setProblem(friendlyAuthError(error));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const alerts = (
    <>
      <Alert tone="success" onDismiss={() => setMessage('')}>
        {message}
      </Alert>
      <Alert tone="error" onDismiss={() => setProblem('')}>
        {problem}
      </Alert>
    </>
  );
  return { run, busy, alerts, setProblem };
}

/** Everything the hostel pages share, live. */
export function useHostel() {
  const [rooms, setRooms] = useState(null);
  const [beds, setBeds] = useState([]);
  const [leave, setLeave] = useState(null);
  const [calls, setCalls] = useState(null);
  const [incidents, setIncidents] = useState(null);
  const today = todayIso();
  useEffect(() => lms.subscribeHostelRooms(setRooms, () => setRooms([])), []);
  useEffect(() => lms.subscribeHostelBeds(setBeds, () => setBeds([])), []);
  useEffect(() => lms.subscribeHostelLeave({}, setLeave, () => setLeave([])), []);
  useEffect(() => lms.subscribeRollCalls(shift(today, -14), setCalls, () => setCalls([])), [today]);
  useEffect(() => lms.subscribeHostelIncidents(setIncidents, () => setIncidents([])), []);
  return { rooms, beds, leave, calls, incidents };
}

/** Learners who are signed out now, or whose approved leave covers today. */
const awayNow = (leave, today) => (leave || []).filter((item) => item.state === 'out' || (item.state === 'approved' && item.from <= today && item.to >= today));

export function HostelToday({ boarders, hostel, onOpen }) {
  const today = todayIso();
  const { rooms, beds, leave, calls, incidents } = hostel;
  const [duty, setDuty] = useState(null);
  useEffect(() => lms.subscribeDutyWeek(mondayOf(today), setDuty, () => setDuty(null)), [today]);
  if (!boarders || !rooms || !leave || !calls || !incidents) return <Spinner label="Loading the hostel" />;
  const away = awayNow(leave, today);
  const last = calls[0];
  const absent = last ? boarders.filter((learner) => last.records[learner.id] === 'absent') : [];
  const late = leave.filter((item) => item.state === 'out' && item.to < today);
  const capacity = rooms.reduce((total, room) => total + room.beds, 0);
  const asked = leave.filter((item) => item.state === 'requested');
  const open = incidents.filter((item) => item.state !== 'closed');
  const now = (duty && duty.days && duty.days[today]) || {};
  return (
    <div className="stack">
      <div className="stat-grid">
        <StatCard label="Boarders" value={boarders.length} hint={capacity ? `${beds.length} of ${capacity} beds taken` : 'No rooms entered yet'} />
        <StatCard label="On leave now" value={away.length} />
        <StatCard label="Leave requests" value={asked.length} tone={asked.length ? 'warn' : 'default'} />
        <StatCard label="Open incidents" value={open.length} tone={open.length ? 'warn' : 'default'} />
      </div>
      {late.length > 0 && <Alert tone="warning">Should be back already: {late.map((item) => `${item.learnerName} (${formatDate(item.to)})`).join(', ')}.</Alert>}
      <div className="split">
        <section className="card">
          <h2>Last roll call</h2>
          {!last ? (
            <p className="muted">No roll call in the last two weeks.</p>
          ) : (
            <>
              <p>
                {formatDate(last.date)}, {(TIMES.find(([id]) => id === last.time) || ['', last.time])[1].toLowerCase()}, by {last.takenByName}
              </p>
              {absent.length ? (
                <ul className="queue">
                  {absent.map((learner) => (
                    <li key={learner.id}>
                      <strong>{learner.fullName}</strong>
                      <span className="tag tag--warn">Absent</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">Nobody was absent without leave.</p>
              )}
            </>
          )}
          <button type="button" className="button button--small" onClick={() => onOpen('rollcall')}>
            Roll call
          </button>
        </section>
        <section className="card">
          <h2>On duty today</h2>
          {TIMES.some(([id]) => now[id]) ? (
            <ul className="queue">
              {TIMES.filter(([id]) => now[id]).map(([id, label]) => (
                <li key={id}>
                  <span>{label}</span>
                  <strong>{now[id]}</strong>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">Nobody is on the roster for today.</p>
          )}
          <h3 className="family-subhead">Leave requests</h3>
          {asked.length ? (
            <ul className="queue">
              {asked.slice(0, 5).map((item) => (
                <li key={item.id}>
                  <div>
                    <strong>{item.learnerName}</strong>
                    <small>
                      {formatDate(item.from)} to {formatDate(item.to)}
                    </small>
                  </div>
                  <button type="button" className="button button--ghost button--small" onClick={() => onOpen('leave')}>
                    Decide
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">No open requests.</p>
          )}
        </section>
      </div>
    </div>
  );
}

const NEW_ROOM = { name: '', side: 'girls', beds: 4, note: '' };
export function HostelRooms({ boarders, hostel, actor }) {
  const { rooms, beds } = hostel;
  const [form, setForm] = useState(NEW_ROOM);
  const [side, setSide] = useState('girls');
  const { run, busy, alerts, setProblem } = useAction();
  if (!boarders || !rooms) return <Spinner label="Loading rooms" />;
  const byId = new Map(boarders.map((learner) => [learner.id, learner]));
  const placed = new Set(beds.map((bed) => bed.id));
  const shown = rooms.filter((room) => room.side === side);
  const without = boarders.filter((learner) => !placed.has(learner.id));
  const gone = beds.filter((bed) => !byId.has(bed.id));

  const save = async (event) => {
    event.preventDefault();
    if (rooms.some((room) => room.id !== form.id && room.side === form.side && room.name.trim().toLowerCase() === form.name.trim().toLowerCase())) return setProblem('There is a room with this name already.');
    const taken = beds.filter((bed) => bed.roomId === form.id && bed.bed > Number(form.beds));
    if (taken.length) return setProblem(`Bed ${taken[0].bed} is taken by ${taken[0].learnerName}. Move this learner first.`);
    if (await run(() => lms.saveHostelRoom(form, actor), 'Room saved.')) setForm({ ...NEW_ROOM, side: form.side });
    return undefined;
  };

  return (
    <div className="stack">
      {alerts}
      {gone.length > 0 && (
        <Alert tone="warning">
          Not a boarder any more but still in a bed: {gone.map((bed) => `${bed.learnerName} (${bed.roomName})`).join(', ')}.{' '}
          <button type="button" className="link-button" disabled={busy} onClick={() => run(async () => Promise.all(gone.map((bed) => lms.setHostelBed({ id: bed.id }, null, 0, actor))), 'Beds are free again.')}>
            Free these beds
          </button>
        </Alert>
      )}
      <div className="toolbar">
        <div className="segmented" role="group" aria-label="Hostel">
          {Object.entries(SIDES).map(([id, label]) => (
            <button key={id} type="button" aria-pressed={side === id} className={side === id ? 'is-active' : ''} onClick={() => setSide(id)}>
              {label} ({rooms.filter((room) => room.side === id).length})
            </button>
          ))}
        </div>
        <span className="muted">
          {SIDES[side]} without a bed: {without.filter((learner) => sideOf(learner) === side).length}
        </span>
        <button
          type="button"
          className="button button--ghost button--small"
          onClick={() =>
            downloadCsv('Hostel_rooms', [
              { label: 'Hostel', value: (row) => SIDES[row.room.side] },
              { label: 'Room', value: (row) => row.room.name },
              { label: 'Bed', key: 'bed' },
              { label: 'Learner', key: 'name' },
              { label: 'Class', key: 'className' }
            ], rooms.flatMap((room) => Array.from({ length: room.beds }, (unused, index) => {
              const bed = beds.find((item) => item.roomId === room.id && item.bed === index + 1);
              return { room, bed: index + 1, name: bed ? bed.learnerName : '', className: bed ? byId.get(bed.id)?.className || '' : '' };
            })))
          }
        >
          Export list
        </button>
      </div>
      {shown.length === 0 ? (
        <EmptyState title={`No rooms for ${side} yet`}>Add the rooms below, then choose who sleeps where.</EmptyState>
      ) : (
        <div className="card-grid">
          {shown.map((room) => (
            <section key={room.id} className="card hostel-room">
              <div className="section-head">
                <h3>{room.name}</h3>
                <span className="muted small">
                  {beds.filter((bed) => bed.roomId === room.id).length} of {room.beds}
                </span>
              </div>
              {room.note && <p className="muted small">{room.note}</p>}
              <ol>
                {Array.from({ length: room.beds }, (unused, index) => {
                  const number = index + 1;
                  const bed = beds.find((item) => item.roomId === room.id && item.bed === number);
                  return (
                    <li key={number}>
                      <select
                        aria-label={`${room.name}, bed ${number}`}
                        disabled={busy}
                        value={bed ? bed.id : ''}
                        onChange={(event) => {
                          const next = byId.get(event.target.value);
                          run(async () => {
                            if (bed) await lms.setHostelBed({ id: bed.id }, null, 0, actor);
                            if (next) await lms.setHostelBed(next, room, number, actor);
                          });
                        }}
                      >
                        <option value="">Free bed</option>
                        {bed && <option value={bed.id}>{`${bed.learnerName}${byId.get(bed.id)?.className ? `, ${byId.get(bed.id).className}` : ''}`}</option>}
                        {without
                          .filter((learner) => !sideOf(learner) || sideOf(learner) === room.side)
                          .map((learner) => (
                            <option key={learner.id} value={learner.id}>
                              {learner.fullName}, {learner.className}
                            </option>
                          ))}
                      </select>
                    </li>
                  );
                })}
              </ol>
              <div className="button-row">
                <button type="button" className="button button--ghost button--small" onClick={() => setForm({ id: room.id, name: room.name, side: room.side, beds: room.beds, note: room.note || '' })}>
                  Change room
                </button>
                {!beds.some((bed) => bed.roomId === room.id) && (
                  <ConfirmButton className="button button--ghost button--small" onConfirm={() => run(() => lms.deleteHostelRoom(room.id), 'Room removed.')}>
                    Remove
                  </ConfirmButton>
                )}
              </div>
            </section>
          ))}
        </div>
      )}
      <form className="card form-grid form-grid--four" onSubmit={save}>
        <h2 className="span-all">{form.id ? `Change ${form.name}` : 'Add a room'}</h2>
        <Field label="Name or number">
          <input required maxLength={40} value={form.name} placeholder="Block A, room 3" onChange={(event) => setForm({ ...form, name: event.target.value })} />
        </Field>
        <Field label="Hostel">
          <select value={form.side} onChange={(event) => setForm({ ...form, side: event.target.value })}>
            <option value="girls">Girls</option>
            <option value="boys">Boys</option>
          </select>
        </Field>
        <Field label="Beds">
          <input type="number" required min={1} max={60} value={form.beds} onChange={(event) => setForm({ ...form, beds: event.target.value })} />
        </Field>
        <Field label="Note (optional)">
          <input maxLength={120} value={form.note} onChange={(event) => setForm({ ...form, note: event.target.value })} />
        </Field>
        <div className="span-all button-row">
          <button type="submit" className="button" disabled={busy}>
            Save room
          </button>
          {form.id && (
            <button type="button" className="button button--ghost" onClick={() => setForm(NEW_ROOM)}>
              Cancel
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

const MARKS = [['present', 'Here'], ['absent', 'Absent'], ['leave', 'On leave']];
export function HostelRollCall({ boarders, hostel, actor }) {
  const { beds, leave, calls } = hostel;
  const [date, setDate] = useState(todayIso());
  const [time, setTime] = useState(new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 20 ? 'study' : 'night');
  const [side, setSide] = useState('all');
  const [records, setRecords] = useState({});
  const [note, setNote] = useState('');
  const { run, busy, alerts } = useAction();
  const saved = (calls || []).find((call) => call.id === `${date}_${time}`);
  const ready = calls !== null && leave !== null;
  useEffect(() => {
    if (!ready) return;
    // a new list starts with everybody who is on leave filled in
    const away = Object.fromEntries(awayNow(leave, date).map((item) => [item.learnerUid, 'leave']));
    setRecords(saved ? { ...saved.records } : away);
    setNote(saved ? saved.note || '' : '');
  }, [date, time, ready, saved?.takenAt]);

  if (!boarders || !ready) return <Spinner label="Loading the roll call" />;
  const bedOf = Object.fromEntries(beds.map((bed) => [bed.id, bed]));
  const list = boarders
    .filter((learner) => side === 'all' || sideOf(learner) === side)
    .sort((a, b) => String(bedOf[a.id]?.roomName || '~').localeCompare(String(bedOf[b.id]?.roomName || '~'), 'en', { numeric: true }) || a.fullName.localeCompare(b.fullName));
  const open = list.filter((learner) => !records[learner.id]).length;
  const count = (mark) => boarders.filter((learner) => records[learner.id] === mark).length;

  return (
    <div className="stack">
      {alerts}
      <section className="card stack">
        <div className="toolbar">
          <label className="inline-field">
            <span>Date</span>
            <input type="date" value={date} max={todayIso()} min={shift(todayIso(), -14)} onChange={(event) => event.target.value && setDate(event.target.value)} />
          </label>
          <label className="inline-field">
            <span>Time</span>
            <select value={time} onChange={(event) => setTime(event.target.value)}>
              {TIMES.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="inline-field">
            <span>Show</span>
            <select value={side} onChange={(event) => setSide(event.target.value)}>
              <option value="all">All boarders</option>
              <option value="girls">Girls</option>
              <option value="boys">Boys</option>
            </select>
          </label>
          <button type="button" className="button button--ghost button--small" disabled={!open} onClick={() => setRecords((old) => ({ ...Object.fromEntries(list.map((learner) => [learner.id, 'present'])), ...old }))}>
            Everybody else is here
          </button>
        </div>
        <p className="muted small" role="status">
          {saved ? `Saved by ${saved.takenByName}, ${formatDateTime(saved.takenAt)}. ` : 'Not saved yet. '}
          {count('present')} here, {count('absent')} absent, {count('leave')} on leave.
        </p>
        {boarders.length === 0 ? (
          <EmptyState title="No boarders recorded">The school office marks learners as boarders on their accounts.</EmptyState>
        ) : (
          <div className="table-scroll">
            <table className="data-table roll-table">
              <thead>
                <tr>
                  <th>Learner</th>
                  <th>Room</th>
                  <th>Roll call</th>
                </tr>
              </thead>
              <tbody>
                {list.map((learner) => (
                  <tr key={learner.id}>
                    <td>
                      {learner.fullName}
                      <small className="block muted">{learner.className}</small>
                    </td>
                    <td>{bedOf[learner.id] ? `${bedOf[learner.id].roomName}, bed ${bedOf[learner.id].bed}` : <span className="muted">No bed</span>}</td>
                    <td>
                      <div className="segmented segmented--small" role="group" aria-label={`Roll call for ${learner.fullName}`}>
                        {MARKS.map(([id, label]) => (
                          <button key={id} type="button" aria-pressed={records[learner.id] === id} className={records[learner.id] === id ? `is-active roll--${id}` : ''} onClick={() => setRecords({ ...records, [learner.id]: id })}>
                            {label}
                          </button>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Field label="Note (optional)">
          <input maxLength={300} value={note} onChange={(event) => setNote(event.target.value)} />
        </Field>
        <button type="button" className="button" disabled={busy || !Object.keys(records).length} onClick={() => run(() => lms.saveRollCall({ date, time, records, note }, actor), 'Roll call saved.')}>
          {busy ? 'Saving…' : 'Save roll call'}
        </button>
        {open > 0 && <p className="muted small">{open} on this list have no mark yet.</p>}
      </section>
      {calls.length > 0 && (
        <section className="card">
          <h2>Last two weeks</h2>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Time</th>
                  <th>Here</th>
                  <th>Absent</th>
                  <th>On leave</th>
                  <th>By</th>
                </tr>
              </thead>
              <tbody>
                {calls.map((call) => {
                  const values = Object.entries(call.records);
                  const names = values.filter(([, mark]) => mark === 'absent').map(([id]) => boarders.find((learner) => learner.id === id)?.fullName || 'Former boarder');
                  return (
                    <tr key={call.id}>
                      <td className="nowrap">{formatDate(call.date)}</td>
                      <td>{(TIMES.find(([id]) => id === call.time) || ['', call.time])[1]}</td>
                      <td>{values.filter(([, mark]) => mark === 'present').length}</td>
                      <td>{names.join(', ') || 'None'}</td>
                      <td>{values.filter(([, mark]) => mark === 'leave').length}</td>
                      <td>{call.takenByName}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

const emptyLeave = () => ({ learnerId: '', from: todayIso(), to: todayIso(), reason: '', collectedBy: '', phone: '' });
/** Used by the hostel (learners = all boarders) and by a parent (learners = their own boarders). */
export function LeaveForm({ learners, actor, state, button, onDone }) {
  const [form, setForm] = useState(() => ({ ...emptyLeave(), learnerId: learners.length === 1 ? learners[0].id : '' }));
  const { run, busy, alerts, setProblem } = useAction();
  const change = (key) => (event) => setForm({ ...form, [key]: event.target.value });
  const submit = async (event) => {
    event.preventDefault();
    const learner = learners.find((item) => item.id === form.learnerId);
    if (!learner) return setProblem('Choose the learner.');
    if (form.to < form.from) return setProblem('The day of return is before the day of leaving.');
    if (await run(() => lms.requestHostelLeave({ ...form, learner, state }, actor), state === 'approved' ? 'Leave recorded.' : 'Request sent to the hostel.')) {
      setForm({ ...emptyLeave(), learnerId: learners.length === 1 ? learners[0].id : '' });
      if (onDone) onDone();
    }
    return undefined;
  };
  return (
    <form className="form-grid form-grid--four" onSubmit={submit}>
      <div className="span-all">{alerts}</div>
      {learners.length > 1 && (
        <Field label="Learner">
          <select required value={form.learnerId} onChange={change('learnerId')}>
            <option value="">Choose</option>
            {learners.map((learner) => (
              <option key={learner.id} value={learner.id}>
                {learner.fullName}, {learner.className}
              </option>
            ))}
          </select>
        </Field>
      )}
      <Field label="Leaves on">
        <input type="date" required min={shift(todayIso(), -1)} value={form.from} onChange={change('from')} />
      </Field>
      <Field label="Back on">
        <input type="date" required min={form.from} value={form.to} onChange={change('to')} />
      </Field>
      <Field label="Reason">
        <input required maxLength={200} value={form.reason} placeholder="Out-weekend, family visit" onChange={change('reason')} />
      </Field>
      <Field label="Who collects the learner">
        <input required maxLength={100} value={form.collectedBy} onChange={change('collectedBy')} />
      </Field>
      <Field label="Phone of this person">
        <input type="tel" maxLength={30} value={form.phone} onChange={change('phone')} />
      </Field>
      <div className="span-all">
        <button type="submit" className="button" disabled={busy}>
          {busy ? 'Saving…' : button}
        </button>
      </div>
    </form>
  );
}

export function HostelLeave({ boarders, hostel, actor }) {
  const { leave } = hostel;
  const [show, setShow] = useState('now');
  const [notes, setNotes] = useState({});
  const { run, busy, alerts } = useAction();
  const today = todayIso();
  if (!boarders || !leave) return <Spinner label="Loading leave" />;
  const asked = leave.filter((item) => item.state === 'requested');
  const current = leave.filter((item) => ['approved', 'out'].includes(item.state) && (item.state === 'out' || item.to >= today));
  const old = leave.filter((item) => !asked.includes(item) && !current.includes(item));
  const shown = { now: [...asked, ...current], old }[show];
  return (
    <div className="stack">
      {alerts}
      <Tabs
        label="Leave"
        active={show}
        onChange={setShow}
        tabs={[
          { id: 'now', label: 'Requests and leave now', badge: asked.length },
          { id: 'old', label: 'Earlier' }
        ]}
      />
      {shown.length === 0 ? (
        <EmptyState title={show === 'now' ? 'No leave at the moment' : 'Nothing yet'}>Parents can ask for leave in the Family Hub. You can also record it below.</EmptyState>
      ) : (
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Learner</th>
                <th>Days</th>
                <th>Reason</th>
                <th>Collected by</th>
                <th>State</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {shown.map((item) => (
                <tr key={item.id}>
                  <td>
                    {item.learnerName}
                    <small className="block muted">{item.className}</small>
                  </td>
                  <td className="nowrap">
                    {formatDate(item.from)}
                    <small className="block muted">back {formatDate(item.to)}</small>
                  </td>
                  <td>
                    {item.reason}
                    <small className="block muted">asked by {item.requestedByName}</small>
                  </td>
                  <td>
                    {item.collectedBy}
                    {item.phone && (
                      <a className="block small" href={`tel:${item.phone.replace(/\s/g, '')}`}>
                        {item.phone}
                      </a>
                    )}
                  </td>
                  <td>
                    <LeaveTag state={item.state} />
                    {item.state === 'out' && item.to < today && <small className="block">Should be back</small>}
                    {item.outAt && <small className="block muted">left {formatDateTime(item.outAt)}</small>}
                    {item.backAt && <small className="block muted">back {formatDateTime(item.backAt)}</small>}
                    {item.note && <small className="block">{item.note}</small>}
                  </td>
                  <td>
                    {item.state === 'requested' && (
                      <div className="stack stack--tight">
                        <input aria-label={`Note about ${item.learnerName}`} placeholder="Note (optional)" maxLength={200} value={notes[item.id] || ''} onChange={(event) => setNotes({ ...notes, [item.id]: event.target.value })} />
                        <div className="button-row">
                          <button type="button" className="button button--small" disabled={busy} onClick={() => run(() => lms.updateHostelLeave(item, 'approved', notes[item.id] || '', actor), 'Leave approved. The family sees it now.')}>
                            Approve
                          </button>
                          <button type="button" className="button button--ghost button--small" disabled={busy} onClick={() => run(() => lms.updateHostelLeave(item, 'refused', notes[item.id] || '', actor), 'Leave refused. The family sees it now.')}>
                            Refuse
                          </button>
                        </div>
                      </div>
                    )}
                    {item.state === 'approved' && item.from <= today && (
                      <button type="button" className="button button--small" disabled={busy} onClick={() => run(() => lms.updateHostelLeave(item, 'out', null, actor))}>
                        Sign out
                      </button>
                    )}
                    {item.state === 'out' && (
                      <button type="button" className="button button--small" disabled={busy} onClick={() => run(() => lms.updateHostelLeave(item, 'back', null, actor))}>
                        Sign in again
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <section className="card">
        <h2>Record leave yourself</h2>
        <p className="muted small">For example when a parent phones. It is approved at once.</p>
        <LeaveForm learners={boarders} actor={actor} state="approved" button="Record leave" />
      </section>
    </div>
  );
}

const KINDS = ['Discipline', 'Fighting or bullying', 'Left without permission', 'Damage or repairs', 'Lost or stolen property', 'Safety', 'Other'];
const newIncident = () => ({ date: todayIso(), kind: KINDS[0], people: '', what: '', action: '', serious: false, state: 'open' });
export function HostelIncidents({ hostel, actor }) {
  const { incidents } = hostel;
  const [form, setForm] = useState(newIncident);
  const [show, setShow] = useState('open');
  const { run, busy, alerts } = useAction();
  if (!incidents) return <Spinner label="Loading incidents" />;
  const change = (key) => (event) => setForm({ ...form, [key]: event.target.type === 'checkbox' ? event.target.checked : event.target.value });
  const submit = async (event) => {
    event.preventDefault();
    if (await run(() => lms.saveHostelIncident(form, actor), 'Incident saved.')) setForm(newIncident());
  };
  const shown = incidents.filter((item) => (show === 'open' ? item.state !== 'closed' : item.state === 'closed'));
  return (
    <div className="split split--wide-right">
      <form className="card form-grid" onSubmit={submit}>
        <h2>{form.id ? 'Change the incident' : 'Record an incident'}</h2>
        <p className="muted small">Only hostel staff and the school management can read this.</p>
        {alerts}
        <Field label="Date">
          <input type="date" required max={todayIso()} value={form.date} onChange={change('date')} />
        </Field>
        <Field label="Kind">
          <select value={form.kind} onChange={change('kind')}>
            {KINDS.map((kind) => (
              <option key={kind}>{kind}</option>
            ))}
          </select>
        </Field>
        <Field label="Who or where">
          <input required maxLength={200} value={form.people} onChange={change('people')} />
        </Field>
        <Field label="What happened">
          <textarea required rows={4} maxLength={3000} value={form.what} onChange={change('what')} />
        </Field>
        <Field label="What was done about it">
          <textarea rows={3} maxLength={3000} value={form.action} onChange={change('action')} />
        </Field>
        <label className="checkbox">
          <input type="checkbox" checked={form.serious} onChange={change('serious')} />
          Serious: the principal has to see this
        </label>
        <div className="button-row">
          <button type="submit" className="button" disabled={busy}>
            Save
          </button>
          {form.id && (
            <button type="button" className="button button--ghost" onClick={() => setForm(newIncident())}>
              Cancel
            </button>
          )}
        </div>
      </form>
      <section className="card">
        <div className="section-head">
          <h2>Incidents</h2>
          <div className="segmented" role="group" aria-label="Which incidents">
            {[['open', 'Open'], ['closed', 'Closed']].map(([id, label]) => (
              <button key={id} type="button" aria-pressed={show === id} className={show === id ? 'is-active' : ''} onClick={() => setShow(id)}>
                {label}
              </button>
            ))}
          </div>
        </div>
        {shown.length === 0 ? (
          <p className="muted">{show === 'open' ? 'No open incidents.' : 'No closed incidents.'}</p>
        ) : (
          <ul className="notice-list notice-list--compact">
            {shown.map((item) => (
              <li key={item.id} className="notice-card">
                <div className="notice-card__meta">
                  <span className={`tag ${item.serious ? 'tag--warn' : ''}`}>{item.serious ? `Serious: ${item.kind}` : item.kind}</span>
                  <time>{formatDate(item.date)}</time>
                </div>
                <h3>{item.people}</h3>
                <p className="notice-card__body">{item.what}</p>
                {item.action && <p className="notice-card__body muted">Done: {item.action}</p>}
                <div className="button-row">
                  <small className="muted">{item.reportedByName}</small>
                  <button
                    type="button"
                    className="button button--ghost button--small"
                    onClick={() => setForm({ id: item.id, date: item.date, kind: item.kind, people: item.people, what: item.what, action: item.action || '', serious: Boolean(item.serious), state: item.state || 'open' })}
                  >
                    Change
                  </button>
                  <button type="button" className="button button--ghost button--small" disabled={busy} onClick={() => run(() => lms.saveHostelIncident({ id: item.id, state: item.state === 'closed' ? 'open' : 'closed' }, actor))}>
                    {item.state === 'closed' ? 'Open again' : 'Close'}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export function HostelDuty({ actor }) {
  const [monday, setMonday] = useState(mondayOf(todayIso()));
  const [week, setWeek] = useState(undefined);
  const [days, setDays] = useState({});
  const [dirty, setDirty] = useState(false);
  const [staff, setStaff] = useState([]);
  const { run, busy, alerts } = useAction();
  useEffect(() => lms.subscribeStaffProfiles(setStaff, () => setStaff([])), []);
  useEffect(() => {
    setWeek(undefined);
    return lms.subscribeDutyWeek(monday, setWeek, () => setWeek(null));
  }, [monday]);
  useEffect(() => {
    setDays((week && week.days) || {});
    setDirty(false);
  }, [week]);
  const names = useMemo(() => staff.map((person) => person.displayName).filter(Boolean).sort(), [staff]);
  const dates = Array.from({ length: 7 }, (unused, index) => shift(monday, index));
  const go = (next) => setMonday(next);
  return (
    <section className="card stack">
      {alerts}
      <div className="toolbar">
        <button type="button" className="button button--ghost button--small" disabled={dirty} onClick={() => go(shift(monday, -7))}>
          Week before
        </button>
        <strong>
          {formatDate(monday)} to {formatDate(shift(monday, 6))}
        </strong>
        <button type="button" className="button button--ghost button--small" disabled={dirty} onClick={() => go(shift(monday, 7))}>
          Week after
        </button>
      </div>
      {week === undefined ? (
        <Spinner label="Loading the roster" />
      ) : (
        <div className="table-scroll">
          <table className="data-table duty">
            <thead>
              <tr>
                <th>Day</th>
                {TIMES.map(([id, label]) => (
                  <th key={id}>{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {dates.map((date) => (
                <tr key={date} className={date === todayIso() ? 'is-today' : ''}>
                  <td className="nowrap">{new Date(`${date}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</td>
                  {TIMES.map(([id, label]) => (
                    <td key={id}>
                      <input
                        list="duty-names"
                        maxLength={80}
                        aria-label={`${label}, ${date}`}
                        value={(days[date] && days[date][id]) || ''}
                        onChange={(event) => {
                          setDays({ ...days, [date]: { ...days[date], [id]: event.target.value } });
                          setDirty(true);
                        }}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <datalist id="duty-names">
            {names.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </div>
      )}
      <div className="button-row">
        <button type="button" className="button" disabled={busy || !dirty} onClick={() => run(() => lms.saveDutyWeek(monday, days, actor), 'Roster saved.')}>
          Save roster
        </button>
        {dirty && (
          <button
            type="button"
            className="button button--ghost"
            onClick={() => {
              setDays((week && week.days) || {});
              setDirty(false);
            }}
          >
            Undo changes
          </button>
        )}
      </div>
    </section>
  );
}

/** The hostel in the Principal's Hub. */
export function HostelForManagement({ learners, actor }) {
  const boarders = useMemo(() => learners.filter((learner) => learner.boarder), [learners]);
  const hostel = useHostel();
  const [tab, setTab] = useState('today');
  return (
    <div className="stack">
      <Tabs
        label="Hostel"
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'today', label: 'Today' },
          { id: 'leave', label: 'Leave', badge: (hostel.leave || []).filter((item) => item.state === 'requested').length },
          { id: 'incidents', label: 'Incidents', badge: (hostel.incidents || []).filter((item) => item.serious && item.state !== 'closed').length },
          { id: 'rooms', label: 'Rooms' },
          { id: 'rollcall', label: 'Roll call' },
          { id: 'duty', label: 'Duty roster' }
        ]}
      />
      {tab === 'today' && <HostelToday boarders={boarders} hostel={hostel} onOpen={setTab} />}
      {tab === 'leave' && <HostelLeave boarders={boarders} hostel={hostel} actor={actor} />}
      {tab === 'incidents' && <HostelIncidents hostel={hostel} actor={actor} />}
      {tab === 'rooms' && <HostelRooms boarders={boarders} hostel={hostel} actor={actor} />}
      {tab === 'rollcall' && <HostelRollCall boarders={boarders} hostel={hostel} actor={actor} />}
      {tab === 'duty' && <HostelDuty actor={actor} />}
    </div>
  );
}

/** What a boarder and the parents see: the bed, and the leave. Only parents can ask for leave. */
export function HostelFamily({ learner, actor, canAsk }) {
  const [bed, setBed] = useState(undefined);
  const [leave, setLeave] = useState(null);
  const { run, alerts } = useAction();
  useEffect(() => lms.subscribeHostelBed(learner.id, setBed, () => setBed(null)), [learner.id]);
  useEffect(() => lms.subscribeHostelLeave({ familyUid: actor.uid }, setLeave, () => setLeave([])), [actor.uid]);
  const mine = (leave || []).filter((item) => item.learnerUid === learner.id);
  return (
    <div className="stack">
      {alerts}
      <div className="stat-grid">
        <StatCard label="Room" value={bed ? bed.roomName : '—'} hint={bed ? `Bed ${bed.bed}` : bed === null ? 'No bed recorded yet' : ''} />
        <StatCard label="Leave" value={mine.some((item) => item.state === 'out') ? 'Out of the hostel' : 'In the hostel'} />
      </div>
      {canAsk && (
        <section className="card">
          <h2>Ask for leave for {learner.fullName}</h2>
          <p className="muted small">The hostel staff decide. You see the answer here.</p>
          <LeaveForm key={learner.id} learners={[learner]} actor={actor} state="requested" button="Send request" />
        </section>
      )}
      <section className="card">
        <h2>Leave</h2>
        {leave === null ? (
          <Spinner label="Loading leave" />
        ) : mine.length === 0 ? (
          <p className="muted">No leave yet.</p>
        ) : (
          <ul className="queue">
            {mine.map((item) => (
              <li key={item.id}>
                <div>
                  <strong>
                    {formatDate(item.from)} to {formatDate(item.to)}
                  </strong>
                  <small>
                    {item.reason}. Collected by {item.collectedBy}
                    {item.note ? `. Hostel: ${item.note}` : ''}
                  </small>
                </div>
                <span className="nowrap">
                  <LeaveTag state={item.state} />{' '}
                  {item.state === 'requested' && item.requestedByUid === actor.uid && (
                    <button type="button" className="link-button" onClick={() => run(() => lms.updateHostelLeave(item, 'cancelled', null, actor))}>
                      Withdraw
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
