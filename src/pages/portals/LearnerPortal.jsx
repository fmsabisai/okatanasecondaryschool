import React, { useEffect, useMemo, useState } from 'react';
import PortalShell, { usePortalSection } from '../../components/PortalShell.jsx';
import NoticeBoard from '../../components/NoticeBoard.jsx';
import ChatPanel from '../../components/ChatPanel.jsx';
import { AttendanceSummary, useTestSeriesLog } from '../../components/TestSeriesLogView.jsx';
import { Alert, Spinner } from '../../components/ui.jsx';
import { useSession } from '../../context/SessionContext.jsx';
import { lms } from '../../services/lmsService.js';
import { chat } from '../../services/chatService.js';
import { HostelFamily } from './hostel/HostelDesk.jsx';
import { Home, LearnerTimetable, LrcUpdates, Results, Tasks, teacherContacts, useLearnerActivities } from './learnerViews.jsx';

/**
 * Family Hub, learner side: the learner's own dashboard, results, tasks to hand in,
 * timetable, attendance, messages with their teachers, and notices. Parents have their
 * own side (ParentPortal.jsx).
 */
const SECTIONS = [
  { id: 'dashboard', label: 'My dashboard', icon: 'home', blurb: 'Today at a glance' },
  { id: 'gradebook', label: 'Gradebook', icon: 'chart', blurb: 'My marks and feedback' },
  { id: 'tasks', label: 'Tasks & submissions', icon: 'task', blurb: 'Work to hand in' },
  { id: 'timetable', label: 'Timetable', icon: 'clock', blurb: 'My lessons' },
  { id: 'attendance', label: 'Attendance', icon: 'check', blurb: 'Days present this term' },
  { id: 'hostel', label: 'Hostel', icon: 'bed', blurb: 'My room and leave' },
  { id: 'messages', label: 'Messages', icon: 'chat', blurb: 'Talk to my teachers' },
  { id: 'notices', label: 'Notices & LRC', icon: 'bell', blurb: 'News from the school' }
];

export default function LearnerPortal() {
  const { actor, profile } = useSession();
  const [section, setSection] = usePortalSection('dashboard');
  const [learner, setLearner] = useState(undefined);
  const [classes, setClasses] = useState([]);
  const [unread, setUnread] = useState(0);
  const [staff, setStaff] = useState([]);
  useEffect(() => lms.subscribeStaffProfiles(setStaff, () => setStaff([])), []);

  useEffect(() => lms.subscribeLearner(actor.uid, setLearner, () => setLearner(null)), [actor.uid]);
  useEffect(() => lms.subscribeClasses(setClasses, () => setClasses([])), []);
  useEffect(() => chat.subscribeThreads(actor.uid, (threads) => setUnread(threads.reduce((total, thread) => total + (thread.unread || 0), 0))), [actor.uid]);

  const activities = useLearnerActivities(learner || null);
  const entries = useTestSeriesLog(learner ? learner.id : null);
  const contacts = useMemo(() => teacherContacts({ learner, activities, classes, staff, includeHostel: true }), [learner, activities, classes, staff]);

  if (learner === undefined) return <Spinner label="Loading your portal" />;
  if (learner === null) {
    return (
      <main className="page container section narrow">
        <Alert tone="warning">Your learner record has not been created yet. Please ask the school office to complete your registration.</Alert>
      </main>
    );
  }

  const tasksOpen = activities.filter((activity) => activity.mode === 'online' && activity.dueDate && activity.dueDate > Date.now()).length;
  const sections = SECTIONS.filter((item) => item.id !== 'hostel' || learner.boarder).map((item) => {
    if (item.id === 'messages' && unread) return { ...item, badge: unread };
    if (item.id === 'tasks' && tasksOpen) return { ...item, badge: tasksOpen };
    return item;
  });

  return (
    <PortalShell
      title={`Family Hub · Learner ${learner.className || ''}`}
      sections={sections}
      active={section}
      onSelect={setSection}
      headerExtra={
        <span className="tag">
          {learner.fullName} · {learner.className}
        </span>
      }
    >
      {section === 'dashboard' && (
        <Home learner={learner} entries={entries} activities={activities} unread={unread} onOpen={setSection} isOwnAccount sections={sections} resultsSection="gradebook" />
      )}
      {section === 'gradebook' && <Results learner={learner} entries={entries} />}
      {section === 'hostel' && learner.boarder && <HostelFamily learner={learner} actor={actor} canAsk={false} />}
      {section === 'tasks' && <Tasks activities={activities} learner={learner} canSubmit />}
      {section === 'timetable' && <LearnerTimetable learner={learner} />}
      {section === 'attendance' && (
        <section className="card">
          <AttendanceSummary learnerId={learner.id} />
        </section>
      )}
      {section === 'messages' && (
        <ChatPanel
          me={{ uid: actor.uid, name: profile.displayName || actor.displayName, role: 'learner' }}
          contacts={contacts}
          emptyHint="Choose one of your teachers to send them a message. Keep messages about school work and polite."
        />
      )}
      {section === 'notices' && (
        <div className="split">
          <section className="card">
            <h2>Class &amp; school notices</h2>
            <NoticeBoard classIds={learner.classId ? [learner.classId] : []} maxItems={30} showFilters />
          </section>
          <section className="card">
            <h2>LRC updates</h2>
            <LrcUpdates />
          </section>
        </div>
      )}
    </PortalShell>
  );
}
