import React, { useEffect, useMemo, useState } from 'react';
import { staffDirectory } from '../../services/staffDirectory.js';
import StaffTiles, { useStaffCard } from '../../components/StaffTiles.jsx';
import { EmptyState, Spinner } from '../../components/ui.jsx';
import { PageHero, SectionHead } from '../../components/Sign.jsx';
import { STAFF_TYPE_LABELS, designationLabel } from '../../services/roles.js';

// Management is not a department of subjects: the principal and the heads of department are in it,
// and every head is also in the own department.
const MANAGEMENT = STAFF_TYPE_LABELS.management;
const isManagement = (name) => String(name).toLowerCase() === MANAGEMENT.toLowerCase();
const GROUP_ICONS = { management: 'medal', teaching: 'chalkboard-teacher', hostel: 'bed', office: 'briefcase' };
const GROUP_ORDER = ['management', 'teaching', 'hostel', 'office'];

export default function StaffDirectory() {
  const [staff, setStaff] = useState(null);
  const [search, setSearch] = useState('');
  const [department, setDepartment] = useState('All');
  const [timetables, setTimetables] = useState([]);

  useEffect(() => staffDirectory.subscribePeople(setStaff), []);
  useEffect(() => staffDirectory.subscribeTimetables(setTimetables), []);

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
  const { show, card } = useStaffCard({ staff: staff || [], order, timetables });

  return (
    <main className="page">
      <PageHero icon="chalkboard-teacher" title="Staff directory">
        The teachers and leaders of Okatana Secondary School, with the subjects they teach and their timetables.
      </PageHero>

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
                <SectionHead icon={GROUP_ICONS[group]} title={STAFF_TYPE_LABELS[group]} />
                <StaffTiles people={people} timetables={timetables} onSelect={show} />
              </div>
            );
          })
        )}
      </section>

      {card}
    </main>
  );
}
