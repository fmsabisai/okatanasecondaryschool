import React, { useCallback, useState } from 'react';
import { flushSync } from 'react-dom';
import { Avatar } from './ui.jsx';
import Icon, { subjectIcon } from './Icon.jsx';
import StaffCard from './StaffCard.jsx';
import { openLine, timetableOf } from '../services/staffDirectory.js';
import { designationLabel } from '../services/roles.js';
import { cardPhotoOf } from '../services/staffPhotos.js';

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The card of one person at a time. Returns what opens it, and the card itself for the end of the page. */
export function useStaffCard({ staff, order, timetables }) {
  const [selected, setSelected] = useState(null);
  const close = useCallback(() => setSelected(null), []);
  // The photo of the tile grows into the portrait of the card, where the browser can do that.
  const show = (person, event) => {
    const change = () => flushSync(() => setSelected(person));
    if (!document.startViewTransition || calm()) { change(); return; }
    const from = event?.currentTarget?.querySelector('img');
    if (from) from.style.viewTransitionName = 'staff-photo';
    document.startViewTransition(() => { if (from) from.style.viewTransitionName = ''; change(); });
  };
  return { show, card: <StaffCard person={selected} staff={staff} order={order} timetable={selected && timetableOf(selected, timetables)} onSelect={show} onClose={close} /> };
}

const emblem = (person, role) => {
  if (/^(deputy )?principal/i.test(role)) return 'medal';
  if (person.subjects?.length) return subjectIcon(person.subjects[0]);
  if (person.staffType === 'hostel') return 'house-line';
  return /head/i.test(role) ? 'users-three' : 'chalkboard-teacher';
};

// The tile leans towards the pointer, and its light follows.
const lean = (event) => {
  if (event.pointerType !== 'mouse') return;
  const tile = event.currentTarget;
  tile.classList.add('is-near');
  const box = tile.getBoundingClientRect();
  const x = (event.clientX - box.left) / box.width;
  const y = (event.clientY - box.top) / box.height;
  tile.style.setProperty('--x', `${x * 100}%`);
  tile.style.setProperty('--y', `${y * 100}%`);
  tile.style.setProperty('--turn', `${(x - 0.5) * 13}deg`);
  tile.style.setProperty('--tip', `${(0.5 - y) * 10}deg`);
};
const rest = ({ currentTarget: tile }) => {
  tile.classList.remove('is-near');
  ['--turn', '--tip'].forEach((name) => tile.style.removeProperty(name));
};

export function StaffTile({ person, timetable, onSelect }) {
  const [role, leads] = (person.position || 'Teacher').split(' — ');
  const duties = (person.designations || []).map(designationLabel).filter((label) => label !== person.position);
  const photo = cardPhotoOf(person);
  return (
    <button type="button" className={`staff-tile ${person.vacant ? 'is-vacant' : ''}`} onPointerMove={lean} onPointerLeave={rest} onClick={(event) => onSelect(person, event)}>
      <span className="staff-tile__body">
        <span className={`staff-tile__shield ${photo ? '' : 'is-plain'}`}>
          <span className="staff-tile__photo">
            {photo ? <img src={photo} alt="" width="480" height="514" loading="lazy" decoding="async" /> : person.vacant ? <Icon name="hourglass-medium" size={92} /> : <Avatar name={person.displayName} photoURL={person.photoURL} size={112} />}
          </span>
        </span>
        <span className="staff-tile__emblem" aria-hidden="true">
          <span className="key__shield">
            <span className="key__side"><Icon name={emblem(person, role)} size={25} /></span>
            <span className="key__side key__side--back"><Icon name="arrow-right" size={20} /></span>
          </span>
        </span>
        <span className="staff-tile__text">
          <strong>{person.displayName}</strong>
          <em>{role}</em>
          {[leads, ...duties].filter(Boolean).map((line) => <span key={line}>{line}</span>)}
          {person.subjects?.length > 0 && <span>{person.subjects.join(', ')}</span>}
          {person.classes?.length > 0 && <span className="staff-tile__class"><Icon name="chalkboard-teacher" size={20} />Class teacher of {person.classes.join(', ')}</span>}
          {person.vacant && <span className="staff-tile__open">{openLine(person)}</span>}
          {timetable && <span className="staff-tile__class"><Icon name="calendar-dots" size={20} />Timetable</span>}
        </span>
        <span className="staff-tile__light" aria-hidden="true" />
      </span>
    </button>
  );
}

/** Somebody of a council or a board: the same look, without a card behind it. */
export function CouncilTile({ name, photoURL = '', role, icon, lines = [], quote = '', children }) {
  return (
    <article className="staff-tile staff-tile--still" onPointerMove={lean} onPointerLeave={rest}>
      <span className="staff-tile__body">
        <span className={`staff-tile__shield ${photoURL ? '' : 'is-plain'}`}>
          <span className="staff-tile__photo">
            {photoURL ? <img src={photoURL} alt="" loading="lazy" decoding="async" /> : <Avatar name={name.replace(/^(Mr|Ms|Mrs|Miss|Dr|Tate|Meme)\.? /, '')} size={112} />}
          </span>
        </span>
        <span className="staff-tile__emblem" aria-hidden="true">
          <span className="key__shield">
            <span className="key__side"><Icon name={icon} size={25} /></span>
            <span className="key__side key__side--back"><Icon name={icon} size={25} /></span>
          </span>
        </span>
        <span className="staff-tile__text">
          <strong>{name}</strong>
          <em>{role}</em>
          {lines.filter(Boolean).map((line) => <span key={line}>{line}</span>)}
          {quote && <q>{quote}</q>}
          {children}
        </span>
        <span className="staff-tile__light" aria-hidden="true" />
      </span>
    </article>
  );
}

/** Staff as shields in the school colours. Each one opens the card of that person. */
export default function StaffTiles({ people, timetables = [], onSelect }) {
  return (
    <div className="staff-tiles">
      {people.map((person) => <StaffTile key={person.id} person={person} timetable={timetableOf(person, timetables)} onSelect={onSelect} />)}
    </div>
  );
}
