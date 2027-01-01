import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { staffDirectory, timetableOf } from '../../services/staffDirectory.js';
import { flushSync } from 'react-dom';
import StaffCard from '../../components/StaffCard.jsx';
import { Avatar, EmptyState, Spinner } from '../../components/ui.jsx';
import { STAFF_TYPE_LABELS, designationLabel } from '../../services/roles.js';

// Management is not a department of subjects: the principal and the heads of department are in it,
// and every head is also in the own department.
const MANAGEMENT = STAFF_TYPE_LABELS.management;
const isManagement = (name) => String(name).toLowerCase() === MANAGEMENT.toLowerCase();
const GROUP_ORDER = ['management', 'teaching', 'hostel', 'office'];

export default function StaffDirectory() {
  const [staff, setStaff] = useState(null);
  const [search, setSearch] = useState('');
  const [department, setDepartment] = useState('All');
  const [selected, setSelected] = useState(null);

  const [timetables, setTimetables] = useState([]);

  useEffect(() => staffDirectory.subscribePeople(setStaff), []);
  useEffect(() => staffDirectory.subscribeTimetables(setTimetables), []);
  const timetable = selected && timetableOf(selected, timetables);

  const departments = useMemo(
    () => ['All', MANAGEMENT, ...[...new Set((staff || []).map((person) => person.department).filter((name) => name && !isManagement(name)))].sort()],
    [staff]
  );

  const filtered = (staff || []).filter((person) => {
    const haystack = [person.displayName, person.position, person.department, ...(person.subjects || []), ...(person.classes || []), ...(person.designations || []).map(designationLabel)].join(' ').toLowerCase();
    const matchesSearch = !search.trim() || haystack.includes(search.trim().toLowerCase());
    const matchesDepartment = department === 'All' || (department === MANAGEMENT ? person.staffType === 'management' : person.department === department);
    return matchesSearch && matchesDepartment;
  });

  const order = GROUP_ORDER.flatMap((group) => filtered.filter((person) => (person.staffType || 'teaching') === group));

  // The small photo grows into the portrait of the card, where the browser can do that.
  const show = (person, event) => {
    const change = () => flushSync(() => setSelected(person));
    if (!document.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { change(); return; }
    const from = event?.currentTarget?.querySelector('.avatar');
    if (from) from.style.viewTransitionName = 'staff-photo';
    document.startViewTransition(() => { if (from) from.style.viewTransitionName = ''; change(); });
  };
  const close = useCallback(() => setSelected(null), []);

  return (
    <main className="page">
      <header className="page-hero">
        <p className="eyebrow">People</p>
        <h1>Staff directory</h1>
        <p className="lede">The teachers and leaders of Okatana Secondary School, with the subjects they teach and their timetables.</p>
      </header>

      <section className="container section">
        <div className="toolbar">
          <label className="inline-field inline-field--grow">
            <span className="sr-only">Search staff</span>
            <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by name, subject or class" />
          </label>
          {departments.length > 2 && (
            <label className="inline-field">
              <span>Department</span>
              <select value={department} onChange={(event) => setDepartment(event.target.value)}>
                {departments.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </label>
          )}
        </div>

        {staff === null ? (
          <Spinner label="Loading staff" />
        ) : filtered.length === 0 ? (
          <EmptyState title={staff.length ? 'No staff match your search' : 'Staff profiles are being added'}>
            {staff.length ? 'Try another name or subject.' : 'Teachers publish their profiles from the teacher portal.'}
          </EmptyState>
        ) : (
          GROUP_ORDER.map((group) => {
            const people = filtered.filter((person) => (person.staffType || 'teaching') === group);
            if (!people.length) return null;
            return (
              <div key={group} className="staff-group">
                <h2 className="section-title">{STAFF_TYPE_LABELS[group]}</h2>
                <div className="people-grid">
                  {people.map((person) => (
                    <button key={person.id} type="button" className="person-card person-card--button" onClick={(event) => show(person, event)}>
                      <Avatar name={person.displayName} photoURL={person.photoURL} size={108} />
                      <h3>{person.displayName}</h3>
                      <p className="person-card__role">{person.position || 'Teacher'}</p>
                      {(person.designations || []).filter((designation) => designationLabel(designation) !== person.position).length > 0 && (
                        <p className="person-card__dept">
                          {(person.designations || [])
                            .map(designationLabel)
                            .filter((label) => label !== person.position)
                            .join(' · ')}
                        </p>
                      )}
                      {person.subjects && person.subjects.length > 0 && <p className="person-card__subjects">{person.subjects.join(' · ')}</p>}
                      {person.classes.length > 0 && <p className="person-card__subjects">Class teacher of {person.classes.join(', ')}</p>}
                      {timetableOf(person, timetables) && <span className="person-card__more">See timetable</span>}
                    </button>
                  ))}
                </div>
              </div>
            );
          })
        )}
      </section>

      <StaffCard person={selected} staff={staff || []} order={order} timetable={timetable} onSelect={show} onClose={close} />
    </main>
  );
}
