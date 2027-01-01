import React, { useEffect, useMemo, useState } from 'react';
import { staffDirectory, timetableOf } from '../../services/staffDirectory.js';
import TimetableViewer from '../../components/TimetableViewer.jsx';
import { Avatar, EmptyState, Modal, Spinner } from '../../components/ui.jsx';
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
                    <button key={person.id} type="button" className="person-card person-card--button" onClick={() => setSelected(person)}>
                      <Avatar name={person.displayName} photoURL={person.photoURL} size={88} />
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

      <Modal open={Boolean(selected)} wide={Boolean(timetable)} title={selected ? selected.displayName : ''} onClose={() => setSelected(null)}>
        {selected && (
          <div className="profile-detail">
            <Avatar name={selected.displayName} photoURL={selected.photoURL} size={100} />
            <dl className="detail-list">
              <dt>Position</dt>
              <dd>{selected.position || 'Teacher'}</dd>
              {(selected.designations || []).length > 0 && (
                <>
                  <dt>Responsibilities</dt>
                  <dd>{selected.designations.map(designationLabel).join(', ')}</dd>
                </>
              )}
              {selected.department && (
                <>
                  <dt>Department</dt>
                  <dd>{selected.department}</dd>
                </>
              )}
              {selected.subjects && selected.subjects.length > 0 && (
                <>
                  <dt>Subjects</dt>
                  <dd>{selected.subjects.join(', ')}</dd>
                </>
              )}
              {selected.classes.length > 0 && (
                <>
                  <dt>Class teacher of</dt>
                  <dd>{selected.classes.join(', ')}</dd>
                </>
              )}
              {selected.qualifications && (
                <>
                  <dt>Qualifications</dt>
                  <dd>{selected.qualifications}</dd>
                </>
              )}
            </dl>
            {selected.bio && <p>{selected.bio}</p>}
            <section className="profile-detail__timetable">
              <h3>Timetable</h3>
              {timetable ? <TimetableViewer timetable={timetable} /> : <p className="muted">The timetable of {selected.displayName} is not published yet.</p>}
            </section>
          </div>
        )}
      </Modal>
    </main>
  );
}
