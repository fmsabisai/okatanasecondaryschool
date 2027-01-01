import React from 'react';
import Icon from './Icon.jsx';
import { NavLink, useSearchParams } from 'react-router-dom';
import { useSession } from '../context/SessionContext.jsx';
import { portalsFor, designationLabel, rolesLabel } from '../services/roles.js';
import { useStaffPhoto } from '../services/staffPhotos.js';
import { Avatar } from './ui.jsx';
import LiveChat, { useLiveRooms } from './LiveChat.jsx';

/**
 * Shared portal layout: a side navigation of sections and a content area.
 * The active section is kept in the URL (?section=...) so it survives a refresh
 * and can be bookmarked or shared between colleagues.
 */
export function usePortalSection(defaultSection) {
  const [params, setParams] = useSearchParams();
  const section = params.get('section') || defaultSection;
  const setSection = (next) => {
    const updated = new URLSearchParams(params);
    updated.set('section', next);
    updated.delete('page');
    setParams(updated, { replace: false });
  };
  return [section, setSection];
}

/**
 * sections: [{ id, label, badge, group }]. A group name is printed above its first section.
 * Every portal gets the Live chat section here, right after Messages.
 */
/** The part of the guide for each role. */
const READER = { principal: 'principal', admin: 'principal', teacher: 'teacher', hostel: 'hostel', hostel_staff: 'hostel', parent: 'parent', learner: 'learner' };

/** One icon for every section, in the menu and on the cards of the dashboards. */
export const SECTION_ICONS = {
  overview: 'house-line', dashboard: 'house-line', today: 'house-line', home: 'compass-tool', approvals: 'seal-check', teaching: 'chart-line-up', hub: 'file-text', records: 'file-text', hostel: 'bed', messages: 'envelope-simple', chat: 'chats-circle', audit: 'clock',
  people: 'users-three', staff: 'key', accounts: 'identification-card', classes: 'chalkboard-teacher', lrc: 'users-four', board: 'buildings', notices: 'megaphone', announcements: 'megaphone', timetables: 'calendar-dots', timetable: 'calendar-dots', demo: 'flask', content: 'image-square', knowledge: 'info', signin: 'key',
  activities: 'list-checks', tasks: 'list-checks', assessments: 'pencil-simple', syllabuses: 'book-open-text', settings: 'certificate', department: 'users-three', gradebook: 'chart-line-up', results: 'chart-line-up', attendance: 'check-circle', subjects: 'book', live: 'bell-ringing', profile: 'identification-card',
  rollcall: 'list-checks', leave: 'sign-in', boarders: 'student', rooms: 'house-line', incidents: 'warning-circle', duty: 'calendar-dots'
};

export default function PortalShell({ title, sections: own, active, onSelect, children, headerExtra, wide = false, bare = false }) {
  const live = useLiveRooms();
  const after = own.findIndex((section) => section.id === 'messages') + 1 || Math.max(1, own.length - 1);
  const sections = [...own.slice(0, after), { id: 'chat', label: 'Live chat', badge: live.fresh, group: own[after - 1]?.group }, ...own.slice(after)];
  const { profile, roles } = useSession();
  const schoolPhoto = useStaffPhoto(roles.some((role) => ['principal', 'admin', 'teacher', 'hostel'].includes(role)) ? profile?.displayName : '');
  const portals = portalsFor(roles);
  const designations = (profile?.designations || []).map(designationLabel).filter(Boolean);
  return (
    <main className="portal">
      <aside className="portal__sidebar">
        <div className="portal__identity">
          <Avatar name={profile?.displayName || ''} photoURL={profile?.photoURL || schoolPhoto} size={48} />
          <div>
            <strong>{profile?.displayName}</strong>
            <span>{designations.length ? designations.join(' · ') : rolesLabel(roles)}</span>
          </div>
        </div>
        {portals.length > 1 && (
          <nav className="portal__switcher" aria-label="Switch portal">
            <span className="portal__switcher-label">Your portals</span>
            {portals.map((portal) => (
              <NavLink key={portal.path} to={portal.path} className={({ isActive }) => (isActive ? 'is-active' : '')}>
                {portal.label}
              </NavLink>
            ))}
          </nav>
        )}
        <nav className="portal__nav" aria-label={`${title} sections`}>
          {sections.map((section, index) => (
            <React.Fragment key={section.id}>
            {section.group && section.group !== sections[index - 1]?.group && <span className="portal__group">{section.group}</span>}
            <button
              type="button"
              className={active === section.id ? 'is-active' : ''}
              aria-current={active === section.id ? 'page' : undefined}
              onClick={() => onSelect(section.id)}
            >
              <Icon name={SECTION_ICONS[section.id] || SECTION_ICONS[section.id.replace(/^hub:/, '')] || 'star'} size={22} />
              <span>{section.label}</span>
              {section.badge ? <span className="badge">{section.badge}</span> : null}
            </button>
            </React.Fragment>
          ))}
        </nav>
        <NavLink className="portal__help" to={`/guide?for=${READER[roles.find((role) => READER[role])] || 'all'}`}><Icon name="play-circle" size={22} />Guide and videos</NavLink>
      </aside>
      <section className={`portal__content ${wide ? 'portal__content--wide' : ''}`}>
        <header className={bare && active !== 'chat' ? 'sr-only' : 'portal__header'}>
          <div>
            <p className="eyebrow">{title}</p>
            <h1>{(sections.find((section) => section.id === active) || sections[0]).label}</h1>
          </div>
          {headerExtra}
        </header>
        {active === 'chat' ? <LiveChat live={live} /> : children}
      </section>
    </main>
  );
}
