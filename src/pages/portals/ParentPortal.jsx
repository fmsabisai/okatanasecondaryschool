import React, { useEffect, useMemo, useState } from 'react';
import PortalShell, { usePortalSection } from '../../components/PortalShell.jsx';
import NoticeBoard from '../../components/NoticeBoard.jsx';
import ChatPanel from '../../components/ChatPanel.jsx';
import { AttendanceSummary, useTestSeriesLog } from '../../components/TestSeriesLogView.jsx';
import { Alert, EmptyState, Spinner } from '../../components/ui.jsx';
import { useSession } from '../../context/SessionContext.jsx';
import { lms } from '../../services/lmsService.js';
import { chat } from '../../services/chatService.js';
import { HostelFamily } from './hostel/HostelDesk.jsx';
import { Home, LearnerTimetable, Results, Tasks, firstName, teacherContacts, useLearnerActivities } from './learnerViews.jsx';

/**
 * Family Hub, parent side: a parent or guardian follows each linked child's results,
 * tasks and teacher feedback, attendance and timetable, reads class announcements, and
 * messages the child's teachers (and the hostel staff for boarders). Parents see their
 * child's tasks, but work is handed in by the learner.
 */
const SECTIONS = [
  { id: 'overview', label: 'Overview', icon: 'home', blurb: 'Today at a glance' },
  { id: 'results', label: 'Test results & feedback', icon: 'chart', blurb: 'Marks and teacher feedback' },
  { id: 'tasks', label: 'Tasks & homework', icon: 'task', blurb: 'Work set and handed in' },
  { id: 'attendance', label: 'Attendance', icon: 'check', blurb: 'Days present this term' },
  { id: 'hostel', label: 'Hostel & leave', icon: 'bed', blurb: 'Room and leave requests' },
  { id: 'messages', label: 'Message teachers', icon: 'chat', blurb: 'Talk to the teachers' },
  { id: 'announcements', label: 'Class announcements', icon: 'bell', blurb: 'News from the school' },
  { id: 'timetable', label: 'Timetable', icon: 'clock', blurb: 'Lessons for the week' }
];

export default function ParentPortal() {
  const { actor, profile } = useSession();
  const [section, setSection] = usePortalSection('overview');
  const [children, setChildren] = useState(null);
  const [childId, setChildId] = useState('');
  const [classes, setClasses] = useState([]);
  const [staff, setStaff] = useState([]);
  const [unread, setUnread] = useState(0);
  const [problem, setProblem] = useState('');

  useEffect(
    () =>
      lms.subscribeLearnersForGuardian(
        actor.uid,
        (list) => {
          const sorted = [...list].sort((a, b) => String(a.fullName).localeCompare(String(b.fullName)));
          setChildren(sorted);
          setChildId((current) => (current && sorted.some((item) => item.id === current) ? current : (sorted[0] && sorted[0].id) || ''));
        },
        () => {
          setChildren([]);
          setProblem("Your children's records could not be loaded. If you have just verified your email, sign out and sign in again.");
        }
      ),
    [actor.uid]
  );
  useEffect(() => lms.subscribeClasses(setClasses, () => setClasses([])), []);
  useEffect(() => lms.subscribeStaffProfiles(setStaff, () => setStaff([])), []);
  useEffect(() => chat.subscribeThreads(actor.uid, (threads) => setUnread(threads.reduce((total, thread) => total + (thread.unread || 0), 0))), [actor.uid]);

  const child = (children || []).find((item) => item.id === childId) || null;
  const activities = useLearnerActivities(child);
  const entries = useTestSeriesLog(child ? child.id : null);
  const contacts = useMemo(() => teacherContacts({ learner: child, activities, classes, staff, includeHostel: true }), [child, activities, classes, staff]);

  if (children === null) return <Spinner label="Loading your children's records" />;

  if (children.length === 0 || !child) {
    return (
      <main className="page container section narrow">
        <Alert tone="error">{problem}</Alert>
        <EmptyState title="No learner linked yet">
          The school links parent accounts to learners. Please contact the office on 065 221 310 or info@okatanass.com with your child's name and class.
        </EmptyState>
      </main>
    );
  }

  const tasksOpen = activities.filter((activity) => activity.mode === 'online' && activity.dueDate && activity.dueDate > Date.now()).length;
  const sections = SECTIONS.filter((item) => item.id !== 'hostel' || child.boarder).map((item) => {
    if (item.id === 'messages' && unread) return { ...item, badge: unread };
    if (item.id === 'tasks' && tasksOpen) return { ...item, badge: tasksOpen };
    return item;
  });

  const childPicker =
    children.length > 1 ? (
      <label className="inline-field family-viewer__picker">
        <span>Child</span>
        <select value={childId} onChange={(event) => setChildId(event.target.value)}>
          {children.map((item) => (
            <option key={item.id} value={item.id}>
              {item.fullName} ({item.className})
            </option>
          ))}
        </select>
      </label>
    ) : (
      <span className="tag">
        {child.fullName} · {child.className}
      </span>
    );

  return (
    <PortalShell title="Family Hub · Parent" sections={sections} active={section} onSelect={setSection} headerExtra={childPicker}>
      <Alert tone="error" onDismiss={() => setProblem('')}>
        {problem}
      </Alert>
      {section === 'overview' && (
        <Home learner={child} entries={entries} activities={activities} unread={unread} onOpen={setSection} isOwnAccount={false} sections={sections} resultsSection="results" />
      )}
      {section === 'results' && <Results learner={child} entries={entries} />}
      {section === 'hostel' && child.boarder && <HostelFamily learner={child} actor={actor} canAsk />}
      {section === 'tasks' && <Tasks activities={activities} learner={child} canSubmit={false} />}
      {section === 'attendance' && (
        <section className="card">
          <AttendanceSummary learnerId={child.id} />
        </section>
      )}
      {section === 'messages' && (
        <ChatPanel
          me={{ uid: actor.uid, name: profile.displayName || actor.displayName, role: 'parent' }}
          contacts={contacts}
          emptyHint={`Choose one of ${firstName(child.fullName)}'s teachers to start a private conversation.`}
        />
      )}
      {section === 'announcements' && (
        <section className="card">
          <NoticeBoard classIds={children.map((item) => item.classId).filter(Boolean)} maxItems={40} showFilters />
        </section>
      )}
      {section === 'timetable' && <LearnerTimetable learner={child} />}
    </PortalShell>
  );
}
