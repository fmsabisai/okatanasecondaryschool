import React, { useEffect, useState } from 'react';
import { Avatar, Modal } from './ui.jsx';
import Icon, { subjectIcon } from './Icon.jsx';
import CrestStage from './crest/CrestStage.jsx';
import TimetableViewer from './TimetableViewer.jsx';
import { designationLabel } from '../services/roles.js';
import { portraitOf } from '../services/staffPhotos.js';

/** The people next to somebody: the department, the heads of department for the principal, or the own teachers for a head. */
function teamOf(person, staff) {
  const others = staff.filter((item) => item.id !== person.id);
  if (person.position === 'Principal') return { title: 'Heads of department', people: others.filter((item) => (item.designations || []).some((one) => one.title === 'Head of Department')) };
  if (!person.department) return { title: '', people: [] };
  const leads = (person.designations || []).some((one) => one.title === 'Head of Department');
  return { title: leads ? 'Teachers in the department' : 'In the same department', people: others.filter((item) => item.department === person.department) };
}

/** One member of staff: the portrait in the shape of the school's shield, what they do, and the school crest that turns with every new person. */
export default function StaffCard({ person, staff, order, timetable, onSelect, onClose }) {
  const [week, setWeek] = useState(false);
  const [all, setAll] = useState(false);
  const id = person ? person.id : '';
  useEffect(() => { setWeek(false); setAll(false); }, [id]);

  const place = person ? order.findIndex((item) => item.id === id) : -1;
  const step = (by) => order[(place + by + order.length) % order.length];
  useEffect(() => {
    if (!person || order.length < 2) return undefined;
    const key = (event) => {
      if (/^(input|select|textarea)$/i.test(event.target.tagName)) return;
      if (event.key === 'ArrowRight') onSelect(step(1));
      if (event.key === 'ArrowLeft') onSelect(step(-1));
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  });

  if (!person) return null;
  const portrait = portraitOf(person.photoURL);
  const duties = (person.designations || []).map(designationLabel).filter((label) => label !== person.position);
  const team = teamOf(person, staff);
  const shown = all ? team.people.length : person.subjects?.length ? 4 : 8;
  const names = team.people.length > shown ? team.people.slice(0, shown - 1) : team.people;
  const facts = [
    person.department && ['buildings', 'Department', person.department],
    person.classes.length > 0 && ['chalkboard-teacher', 'Class teacher of', person.classes.join(', ')]
  ].filter(Boolean);

  return (
    <Modal open bare="staff-card" title={person.displayName} onClose={onClose}>
      <button type="button" className="staff-card__close" onClick={onClose} aria-label="Close"><Icon name="x" size={18} /></button>

      <svg className="staff-card__curve" aria-hidden="true"><clipPath id="staff-shield" clipPathUnits="objectBoundingBox"><path d="M0 0H1V.755C1 .87 .87 .905 .72 .945C.62 .97 .55 .985 .5 1C.45 .985 .38 .97 .28 .945C.13 .905 0 .87 0 .755Z" /></clipPath></svg>
      <div className="staff-card__side">
        <div className={`staff-card__shield ${portrait ? '' : 'is-plain'}`}>
          <div className="staff-card__photo" key={id}>
            {portrait ? <img src={portrait} alt={`Portrait of ${person.displayName}`} width="640" height="960" /> : <Avatar name={person.displayName} photoURL={person.photoURL} size={168} />}
          </div>
        </div>
        {facts.length > 0 && (
          <dl className="staff-card__facts">
            {facts.map(([icon, name, value]) => (
              <div key={name}>
                <Icon name={icon} size={26} />
                <dt>{name}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>

      <div className="staff-card__main">
        <header>
          <h2>{person.displayName}</h2>
          <p className="staff-card__position">{(person.position || 'Teacher').split(' — ')[0]}</p>
          {duties.length > 0 && <p className="staff-card__duties">{duties.join(', ')}</p>}
        </header>

        {person.subjects?.length > 0 && (
          <section>
            <h3>Teaches</h3>
            <ul className="staff-card__subjects">
              {person.subjects.map((subject) => (
                <li key={subject}><Icon name={subjectIcon(subject)} size={26} />{subject}</li>
              ))}
            </ul>
          </section>
        )}
        {person.bio && <p className="staff-card__bio">{person.bio}</p>}
        {person.qualifications && <p className="staff-card__bio"><Icon name="certificate" size={22} />{person.qualifications}</p>}

        {team.people.length > 0 && (
          <section>
            <h3>{team.title}</h3>
            <div className="staff-card__team">
              {names.map((item) => (
                <button key={item.id} type="button" onClick={() => onSelect(item)}>
                  <Avatar name={item.displayName} photoURL={item.photoURL} size={44} />
                  <span>{item.displayName}</span>
                </button>
              ))}
              {names.length < team.people.length && (
                <button type="button" onClick={() => setAll(true)}>
                  <span className="staff-card__more" aria-hidden="true">+{team.people.length - names.length}</span>
                  <span>Show all {team.people.length}</span>
                </button>
              )}
            </div>
          </section>
        )}

        <footer>
          <div className="staff-card__doors">
            {timetable ? (
              <button type="button" className="button" aria-expanded={week} onClick={() => setWeek(!week)}><Icon name="calendar-dots" size={20} />{week ? 'Hide the timetable' : 'See the timetable'}</button>
            ) : (
              <p className="staff-card__none"><Icon name="calendar-dots" size={20} />No timetable published yet</p>
            )}
            {order.length > 1 && (
              <div className="staff-card__steps">
                <button type="button" onClick={() => onSelect(step(-1))} aria-label={`Previous: ${step(-1).displayName}`} title={step(-1).displayName}><Icon name="arrow-left" size={18} /></button>
                <span>{place + 1} of {order.length}</span>
                <button type="button" onClick={() => onSelect(step(1))} aria-label={`Next: ${step(1).displayName}`} title={step(1).displayName}><Icon name="arrow-right" size={18} /></button>
              </div>
            )}
          </div>
          <CrestStage className="staff-card__crest" turnOn={id} />
        </footer>
      </div>

      {timetable && week && <div className="staff-card__week"><TimetableViewer timetable={timetable} /></div>}
    </Modal>
  );
}
