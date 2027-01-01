import React, { useEffect, useMemo, useState } from 'react';
import PortalShell, { usePortalSection } from '../../components/PortalShell.jsx';
import ChatPanel from '../../components/ChatPanel.jsx';
import { Alert, ConfirmButton, EmptyState, Field, Spinner, StatCard } from '../../components/ui.jsx';
import { useSession } from '../../context/SessionContext.jsx';
import { friendlyAuthError } from '../../services/authService.js';
import { lms } from '../../services/lmsService.js';
import { genderLabel, designationLabel } from '../../services/roles.js';
import { downloadCsv, timeAgo } from '../../utils/exportHelper.js';
import { LiveUpdatesManager } from './PrincipalDashboard.jsx';
import AccountSecurity from '../../components/AccountSecurity.jsx';
import { TeacherProfile } from './TeacherPortal.jsx';
import { HostelDuty, HostelIncidents, HostelLeave, HostelRollCall, HostelRooms, HostelToday, useHostel } from './hostel/HostelDesk.jsx';

const SECTIONS = [
  { id: 'today', label: 'Today' },
  { id: 'rollcall', label: 'Roll call', group: 'Hostel' },
  { id: 'leave', label: 'Leave', group: 'Hostel' },
  { id: 'boarders', label: 'Boarders', group: 'Hostel' },
  { id: 'rooms', label: 'Rooms & beds', group: 'Hostel' },
  { id: 'incidents', label: 'Incidents', group: 'Hostel' },
  { id: 'duty', label: 'Duty roster', group: 'Hostel' },
  { id: 'messages', label: 'Parent messages', group: 'Contact' },
  { id: 'notices', label: 'Hostel notices', group: 'Contact' },
  { id: 'live', label: 'Live updates', group: 'Contact' },
  { id: 'profile', label: 'My profile', group: 'Me' }
];

function Boarders({ boarders }) {
  const [search, setSearch] = useState('');
  const [gender, setGender] = useState('all');

  if (boarders === null) return <Spinner label="Loading boarders" />;
  if (boarders.length === 0) {
    return <EmptyState title="No boarders recorded">The school office marks learners as boarders on their accounts.</EmptyState>;
  }

  const visible = boarders.filter((learner) => {
    const matchesGender = gender === 'all' || learner.gender === gender;
    const matchesSearch = !search.trim() || `${learner.fullName} ${learner.className} ${learner.admissionNo || ''}`.toLowerCase().includes(search.trim().toLowerCase());
    return matchesGender && matchesSearch;
  });
  const girls = boarders.filter((learner) => learner.gender === 'female').length;
  const boys = boarders.filter((learner) => learner.gender === 'male').length;

  return (
    <div className="stack">
      <div className="stat-grid">
        <StatCard label="Boarders" value={boarders.length} />
        <StatCard label="Girls" value={girls} />
        <StatCard label="Boys" value={boys} />
        <StatCard label="Gender not recorded" value={boarders.length - girls - boys} tone={boarders.length - girls - boys ? 'warn' : 'default'} />
      </div>
      <section className="card">
        <div className="toolbar">
          <label className="inline-field inline-field--grow">
            <span className="sr-only">Search</span>
            <input type="search" placeholder="Search by name, class or admission number" value={search} onChange={(event) => setSearch(event.target.value)} />
          </label>
          <label className="inline-field">
            <span>Show</span>
            <select value={gender} onChange={(event) => setGender(event.target.value)}>
              <option value="all">All boarders</option>
              <option value="female">Girls</option>
              <option value="male">Boys</option>
            </select>
          </label>
          <button
            type="button"
            className="button button--ghost button--small"
            onClick={() =>
              downloadCsv('Okatana_boarders', [
                { label: 'Full name', key: 'fullName' },
                { label: 'Class', key: 'className' },
                { label: 'Gender', value: (row) => genderLabel(row.gender) },
                { label: 'Admission no', key: 'admissionNo' },
                { label: 'Guardians', value: (row) => Object.values(row.guardianNames || {}).join('; ') }
              ], visible)
            }
          >
            Export CSV
          </button>
        </div>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Class</th>
                <th>Gender</th>
                <th>Guardians on the portal</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((learner) => (
                <tr key={learner.id}>
                  <td>
                    {learner.fullName}
                    {learner.admissionNo && <small className="block muted">{learner.admissionNo}</small>}
                  </td>
                  <td>{learner.className}</td>
                  <td>{genderLabel(learner.gender)}</td>
                  <td>{Object.values(learner.guardianNames || {}).join(', ') || <span className="muted">None linked</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function HostelNotices({ actor }) {
  const [notices, setNotices] = useState([]);
  const [form, setForm] = useState({ title: '', body: '', pinned: false });
  const [problem, setProblem] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => lms.subscribePublicNotices((list) => setNotices(list.filter((notice) => notice.category === 'Hostel')), () => setNotices([]), 60), []);

  const submit = async (event) => {
    event.preventDefault();
    setProblem('');
    setMessage('');
    try {
      await lms.createNotice({ ...form, audience: 'public', category: 'Hostel', ticker: false }, actor);
      setForm({ title: '', body: '', pinned: false });
      setMessage('Published on the notice board under “Hostel”.');
    } catch (error) {
      setProblem(friendlyAuthError(error));
    }
  };

  return (
    <div className="split split--wide-right">
      <form className="card form-grid" onSubmit={submit}>
        <h2>Post a hostel notice</h2>
        <p className="muted small">Hostel notices appear on the public notice board and in the learner and parent portals.</p>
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
          <textarea required rows={5} maxLength={4000} value={form.body} onChange={(event) => setForm({ ...form, body: event.target.value })} />
        </Field>
        <label className="checkbox">
          <input type="checkbox" checked={form.pinned} onChange={(event) => setForm({ ...form, pinned: event.target.checked })} />
          Pin to the top of the notice board
        </label>
        <button type="submit" className="button">
          Publish
        </button>
      </form>
      <section className="card">
        <h2>Hostel notices</h2>
        {notices.length === 0 ? (
          <p className="muted">No hostel notices yet.</p>
        ) : (
          <ul className="notice-list notice-list--compact">
            {notices.map((notice) => (
              <li key={notice.id} className="notice-card">
                <div className="notice-card__meta">
                  <span className="tag">Hostel</span>
                  <time>{timeAgo(notice.createdAt)}</time>
                </div>
                <h3>{notice.title}</h3>
                <p className="notice-card__body">{notice.body}</p>
                <p className="notice-card__author">
                  — {notice.authorName}
                  {notice.authorUid === actor.uid && (
                    <ConfirmButton className="button button--ghost button--small" onConfirm={() => lms.deleteNotice(notice, actor)}>
                      Remove
                    </ConfirmButton>
                  )}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export default function HostelPortal() {
  const { actor, profile } = useSession();
  const [section, setSection] = usePortalSection('today');
  const [learners, setLearners] = useState(null);

  useEffect(() => lms.subscribeAllLearners(setLearners, () => setLearners([])), []);

  const boarders = useMemo(() => (learners === null ? null : learners.filter((learner) => learner.boarder)), [learners]);
  const hostel = useHostel();
  const requests = (hostel.leave || []).filter((item) => item.state === 'requested').length;
  const contacts = useMemo(() => {
    const list = new Map();
    (boarders || []).forEach((learner) => {
      (learner.guardianUids || []).forEach((guardianUid) => {
        list.set(guardianUid, {
          uid: guardianUid,
          name: (learner.guardianNames || {})[guardianUid] || 'Parent',
          role: 'parent',
          context: `Parent of ${learner.fullName} (boarder, ${learner.className})`
        });
      });
    });
    return [...list.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [boarders]);

  const post = (profile?.designations || []).map(designationLabel)[0];
  const title = `Hostel Hub${post ? ` · ${post}` : ''}`;

  return (
    <PortalShell title={title} sections={SECTIONS.map((item) => (item.id === 'leave' && requests ? { ...item, badge: requests } : item))} active={section} onSelect={setSection}>
      {section === 'today' && <HostelToday boarders={boarders} hostel={hostel} onOpen={setSection} />}
      {section === 'rollcall' && <HostelRollCall boarders={boarders} hostel={hostel} actor={actor} />}
      {section === 'leave' && <HostelLeave boarders={boarders} hostel={hostel} actor={actor} />}
      {section === 'rooms' && <HostelRooms boarders={boarders} hostel={hostel} actor={actor} />}
      {section === 'incidents' && <HostelIncidents hostel={hostel} actor={actor} />}
      {section === 'duty' && <HostelDuty actor={actor} />}
      {section === 'boarders' && <Boarders boarders={boarders} />}
      {section === 'notices' && <HostelNotices actor={actor} />}
      {section === 'messages' && (
        <ChatPanel
          me={{ uid: actor.uid, name: actor.displayName, role: 'hostel' }}
          contacts={contacts}
          emptyHint="Parents of boarders can message you here, and you can start a conversation from the list above."
        />
      )}
      {section === 'live' && <LiveUpdatesManager actor={actor} />}
      {section === 'profile' && (
        <div className="stack">
          <TeacherProfile actor={actor} profile={profile} showSubjects={false} />
          <AccountSecurity />
        </div>
      )}
    </PortalShell>
  );
}
