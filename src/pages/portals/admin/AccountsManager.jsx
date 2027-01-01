import React, { useEffect, useMemo, useState } from 'react';
import { Alert, ConfirmButton, Field, Modal, Avatar } from '../../../components/ui.jsx';
import { authRepository, friendlyAuthError } from '../../../services/authService.js';
import { lms, SUBJECTS, subjectIdsFor, gradeLabel } from '../../../services/lmsService.js';
import {
  ROLES,
  ROLE_LABELS,
  ROLE_DESCRIPTIONS,
  DESIGNATION_GROUPS,
  DESIGNATIONS_WITH_DEPARTMENT,
  DEPARTMENTS,
  GENDERS,
  rolesOf,
  designationLabel,
  genderLabel,
  portfolioLabel,
  validateRoles,
  mayTeach
} from '../../../services/roles.js';
import { usesInventedAddress } from '../../../services/usernames.js';
import { timeAgo } from '../../../utils/exportHelper.js';
import { generatePassword } from './accountTools.js';

const STAFF_ROLE_OPTIONS = [ROLES.TEACHER, ROLES.HOSTEL, ROLES.PARENT, ROLES.ADMIN, ROLES.PRINCIPAL];

function isPrincipalActor(actor) {
  return (actor.roles || [actor.role]).includes(ROLES.PRINCIPAL);
}

// ===========================================================================
// Shared pickers
// ===========================================================================

export function DesignationPicker({ value, onChange }) {
  const [choice, setChoice] = useState('');
  const [custom, setCustom] = useState('');
  const [department, setDepartment] = useState(DEPARTMENTS[0]);
  const needsDepartment = DESIGNATIONS_WITH_DEPARTMENT.includes(choice);

  const add = () => {
    const title = choice === '__other' ? custom.trim() : choice;
    if (!title) return;
    const designation = needsDepartment ? { title, department } : { title };
    if (value.some((item) => designationLabel(item) === designationLabel(designation))) return;
    onChange([...value, designation]);
    setChoice('');
    setCustom('');
  };

  return (
    <fieldset className="span-all">
      <legend>Positions / designations</legend>
      <p className="muted small">For example Head of Department, Hostel Matron or Superintendent. A person can hold several.</p>
      <div className="chip-row">
        {value.length === 0 && <span className="muted small">None</span>}
        {value.map((designation) => (
          <span key={designationLabel(designation)} className="tag tag--removable">
            {designationLabel(designation)}
            <button type="button" aria-label={`Remove ${designationLabel(designation)}`} onClick={() => onChange(value.filter((item) => item !== designation))}>
              ×
            </button>
          </span>
        ))}
      </div>
      <div className="toolbar">
        <select value={choice} onChange={(event) => setChoice(event.target.value)} aria-label="Add a position">
          <option value="">Add a position…</option>
          {DESIGNATION_GROUPS.map((group) => (
            <optgroup key={group.id} label={group.label}>
              {group.options.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </optgroup>
          ))}
          <option value="__other">Other (type it)…</option>
        </select>
        {choice === '__other' && <input value={custom} onChange={(event) => setCustom(event.target.value)} placeholder="Position title" aria-label="Position title" />}
        {needsDepartment && (
          <select value={department} onChange={(event) => setDepartment(event.target.value)} aria-label="Department">
            {DEPARTMENTS.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        )}
        <button type="button" className="button button--ghost button--small" onClick={add} disabled={!choice || (choice === '__other' && !custom.trim())}>
          Add
        </button>
      </div>
    </fieldset>
  );
}

function DepartmentPicker({ value, onChange }) {
  return (
    <Field label="Department">
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">None</option>
        {[...new Set([...DEPARTMENTS, ...(value ? [value] : [])])].map((name) => (
          <option key={name}>{name}</option>
        ))}
      </select>
    </Field>
  );
}

function SubjectPicker({ value, onChange }) {
  return (
    <fieldset className="span-all checkbox-grid">
      <legend>Subjects taught</legend>
      {SUBJECTS.map((subject) => (
        <label key={subject} className="checkbox">
          <input
            type="checkbox"
            checked={value.includes(subject)}
            onChange={(event) => onChange(event.target.checked ? [...value, subject] : value.filter((item) => item !== subject))}
          />
          {subject}
        </label>
      ))}
    </fieldset>
  );
}

function LearnerPicker({ learners, value, onChange, legend = 'Link to learner(s)' }) {
  const [search, setSearch] = useState('');
  const matching = learners
    .filter((learner) => !search.trim() || `${learner.fullName} ${learner.admissionNo || ''} ${learner.className}`.toLowerCase().includes(search.trim().toLowerCase()))
    .slice(0, 40);
  return (
    <fieldset className="span-all">
      <legend>{legend}</legend>
      <input type="search" placeholder="Search learners by name, admission number or class" value={search} onChange={(event) => setSearch(event.target.value)} />
      <div className="checkbox-grid checkbox-grid--scroll">
        {matching.map((learner) => (
          <label key={learner.id} className="checkbox">
            <input
              type="checkbox"
              checked={value.includes(learner.id)}
              onChange={(event) => onChange(event.target.checked ? [...value, learner.id] : value.filter((item) => item !== learner.id))}
            />
            {learner.fullName} <small className="muted">{learner.className}</small>
          </label>
        ))}
      </div>
      <small className="muted">{value.length} selected</small>
    </fieldset>
  );
}

function RolePicker({ value, onChange, actor, lockedPrivileged }) {
  const principal = isPrincipalActor(actor);
  return (
    <fieldset className="span-all">
      <legend>Roles (choose all that apply)</legend>
      <div className="role-grid">
        {STAFF_ROLE_OPTIONS.map((role) => {
          const privilegedRole = role === ROLES.PRINCIPAL || role === ROLES.ADMIN;
          const disabled = (privilegedRole && !principal) || lockedPrivileged;
          return (
            <label key={role} className={`role-option ${value.includes(role) ? 'is-checked' : ''} ${disabled ? 'is-disabled' : ''}`}>
              <input
                type="checkbox"
                checked={value.includes(role)}
                disabled={disabled}
                onChange={(event) => onChange(event.target.checked ? [...value, role] : value.filter((item) => item !== role))}
              />
              <span>
                <strong>{ROLE_LABELS[role]}</strong>
                <small>{ROLE_DESCRIPTIONS[role]}</small>
                {privilegedRole && !principal && <small className="muted">Only the principal can give this role.</small>}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

// ===========================================================================
// Create account
// ===========================================================================

const BLANK_ACCOUNT = {
  kind: 'staff',
  roles: [ROLES.TEACHER],
  displayName: '',
  email: '',
  phone: '',
  password: '',
  designations: [],
  subjects: [],
  department: '',
  position: '',
  classId: '',
  admissionNo: '',
  gender: '',
  boarder: false,
  linkedLearnerIds: []
};

export function CreateAccountForm({ classes, learners, actor }) {
  const [form, setForm] = useState({ ...BLANK_ACCOUNT, password: generatePassword() });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [problem, setProblem] = useState('');
  const set = (field, value) => setForm((current) => ({ ...current, [field]: value }));

  const rolesForKind = () => {
    if (form.kind === 'learner') return [ROLES.LEARNER];
    if (form.kind === 'parent') return [ROLES.PARENT];
    return form.roles;
  };

  const submit = async (event) => {
    event.preventDefault();
    setMessage('');
    setProblem('');
    const roles = rolesForKind();
    const roleProblem = validateRoles(roles);
    if (roleProblem) {
      setProblem(roleProblem);
      return;
    }
    if (form.kind === 'learner' && !form.gender) {
      setProblem("Choose the learner's gender (needed for LRC portfolios and hostel allocation).");
      return;
    }
    setBusy(true);
    try {
      const selectedClass = classes.find((item) => item.id === form.classId);
      await authRepository.provisionUser(
        {
          ...form,
          roles,
          className: selectedClass ? selectedClass.name : '',
          grade: selectedClass ? selectedClass.grade : null,
          linkedLearnerIds: roles.includes(ROLES.PARENT) ? form.linkedLearnerIds : []
        },
        actor
      );
      setMessage(
        `Account created for ${form.displayName}. Give them their email (${form.email}) and temporary password: ${form.password}. A verification email has been sent.`
      );
      setForm({ ...BLANK_ACCOUNT, kind: form.kind, roles: form.roles, classId: form.classId, password: generatePassword() });
    } catch (error) {
      setProblem(friendlyAuthError(error));
    } finally {
      setBusy(false);
    }
  };

  const roles = rolesForKind();

  return (
    <form className="card form-grid form-grid--two" onSubmit={submit}>
      <h2 className="span-all">Create an account</h2>
      <Alert tone="success" onDismiss={() => setMessage('')}>
        {message}
      </Alert>
      <Alert tone="error" onDismiss={() => setProblem('')}>
        {problem}
      </Alert>
      <div className="span-all segmented" role="radiogroup" aria-label="Type of account">
        {[
          { id: 'staff', label: 'Staff member' },
          { id: 'parent', label: 'Parent / guardian only' },
          { id: 'learner', label: 'Learner' }
        ].map((kind) => (
          <button key={kind.id} type="button" role="radio" aria-checked={form.kind === kind.id} className={form.kind === kind.id ? 'is-active' : ''} onClick={() => set('kind', kind.id)}>
            {kind.label}
          </button>
        ))}
      </div>

      <Field label="Full name">
        <input required value={form.displayName} onChange={(event) => set('displayName', event.target.value)} />
      </Field>
      <Field label="Email address" hint={roles.includes(ROLES.PARENT) ? 'Parents must verify this address before results are shown.' : undefined}>
        <input type="email" required value={form.email} onChange={(event) => set('email', event.target.value)} />
      </Field>
      <Field label="Phone">
        <input type="tel" value={form.phone} onChange={(event) => set('phone', event.target.value)} />
      </Field>
      <Field label="Temporary password" hint="Share it privately. The person can change it with “Forgot password”.">
        <div className="input-with-button">
          <input required value={form.password} onChange={(event) => set('password', event.target.value)} />
          <button type="button" className="button button--ghost button--small" onClick={() => set('password', generatePassword())}>
            New
          </button>
        </div>
      </Field>

      {form.kind === 'staff' && (
        <>
          <RolePicker value={form.roles} onChange={(value) => set('roles', value)} actor={actor} />
          <DesignationPicker value={form.designations} onChange={(value) => set('designations', value)} />
          <Field label="Title shown on the website (optional)" hint="Leave empty to use the first position, e.g. “Hostel Matron”.">
            <input value={form.position} onChange={(event) => set('position', event.target.value)} />
          </Field>
          {mayTeach(form.roles) && (
            <>
              <DepartmentPicker value={form.department} onChange={(value) => set('department', value)} />
              <SubjectPicker value={form.subjects} onChange={(value) => set('subjects', value)} />
            </>
          )}
        </>
      )}

      {form.kind === 'learner' && (
        <>
          <Field label="Class">
            <select required value={form.classId} onChange={(event) => set('classId', event.target.value)}>
              <option value="">Choose a class</option>
              {classes.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Gender">
            <select required value={form.gender} onChange={(event) => set('gender', event.target.value)}>
              <option value="">Choose</option>
              {GENDERS.map((gender) => (
                <option key={gender.id} value={gender.id}>
                  {gender.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Admission number">
            <input value={form.admissionNo} onChange={(event) => set('admissionNo', event.target.value)} />
          </Field>
          <label className="checkbox">
            <input type="checkbox" checked={form.boarder} onChange={(event) => set('boarder', event.target.checked)} />
            Stays in the hostel (boarder)
          </label>
        </>
      )}

      {roles.includes(ROLES.PARENT) && (
        <LearnerPicker learners={learners} value={form.linkedLearnerIds} onChange={(value) => set('linkedLearnerIds', value)} legend="Their children at Okatana" />
      )}

      <div className="span-all">
        <button type="submit" className="button" disabled={busy}>
          {busy ? 'Creating…' : 'Create account'}
        </button>
      </div>
    </form>
  );
}

// ===========================================================================
// Accounts list and editor
// ===========================================================================

const FILTERS = [
  { id: 'all', label: 'Everyone', test: () => true },
  { id: 'principal', label: 'Principal', test: (user) => rolesOf(user).includes(ROLES.PRINCIPAL) },
  { id: 'admin', label: 'Administrators', test: (user) => rolesOf(user).includes(ROLES.ADMIN) },
  { id: 'teacher', label: 'Teachers', test: (user) => rolesOf(user).includes(ROLES.TEACHER) },
  { id: 'hod', label: 'Heads of Department', test: (user) => (user.designations || []).some((item) => item.title === 'Head of Department') },
  { id: 'hostel', label: 'Hostel staff', test: (user) => rolesOf(user).includes(ROLES.HOSTEL) },
  { id: 'parent', label: 'Parents', test: (user) => rolesOf(user).includes(ROLES.PARENT) },
  { id: 'staff-parent', label: 'Staff who are also parents', test: (user) => rolesOf(user).includes(ROLES.PARENT) && rolesOf(user).some((role) => [ROLES.TEACHER, ROLES.HOSTEL, ROLES.ADMIN, ROLES.PRINCIPAL].includes(role)) },
  { id: 'learner', label: 'Learners', test: (user) => rolesOf(user).includes(ROLES.LEARNER) },
  { id: 'disabled', label: 'Disabled', test: (user) => rolesOf(user).includes(ROLES.DISABLED) }
];

export function AccountsTable({ users, learners, onManage }) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const activeFilter = FILTERS.find((item) => item.id === filter) || FILTERS[0];
  const learnerById = useMemo(() => new Map(learners.map((learner) => [learner.id, learner])), [learners]);

  const filtered = users.filter((user) => {
    const text = `${user.displayName} ${user.email} ${(user.designations || []).map(designationLabel).join(' ')}`.toLowerCase();
    return activeFilter.test(user) && (!search.trim() || text.includes(search.trim().toLowerCase()));
  });

  return (
    <section className="card">
      <h2>All accounts</h2>
      <div className="toolbar">
        <label className="inline-field inline-field--grow">
          <span className="sr-only">Search</span>
          <input type="search" placeholder="Search by name, email or position" value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>
        <label className="inline-field">
          <span>Show</span>
          <select value={filter} onChange={(event) => setFilter(event.target.value)}>
            {FILTERS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label} ({users.filter(item.test).length})
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Roles</th>
              <th>Positions / details</th>
              <th>Last sign-in</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {filtered.map((user) => {
              const roles = rolesOf(user);
              const learner = roles.includes(ROLES.LEARNER) ? learnerById.get(user.uid) : null;
              return (
                <tr key={user.uid}>
                  <td>
                    {user.displayName}
                    <small className="block muted">{user.email}</small>
                  </td>
                  <td>
                    {roles.map((role) => (
                      <span key={role} className={`tag ${role === ROLES.DISABLED ? 'tag--warn' : role === ROLES.PRINCIPAL || role === ROLES.ADMIN ? 'tag--ochre' : ''}`}>
                        {ROLE_LABELS[role] || role}
                      </span>
                    ))}
                  </td>
                  <td className="small">
                    {[
                      ...(user.designations || []).map(designationLabel),
                      ...(learner ? [learner.className, genderLabel(learner.gender), learner.boarder ? 'Boarder' : '', learner.lrcMember ? 'LRC' : ''] : []),
                      roles.includes(ROLES.PARENT) ? `${(user.linkedLearnerIds || []).length} child(ren) linked` : ''
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </td>
                  <td className="nowrap small">{user.lastLoginAt ? timeAgo(user.lastLoginAt) : 'Never'}</td>
                  <td>
                    <button type="button" className="button button--small" onClick={() => onManage(user.uid)}>
                      Manage
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/**
 * The subject groups one learner belongs to. Activities a teacher sets for a subject
 * group (for example Grade 8 Agriculture) reach only learners with that subject ticked
 * here, whatever their class. Activities set for a whole class still reach everyone in it.
 */
function LearnerSubjects({ learner, actor }) {
  const [subjects, setSubjects] = useState(learner.subjects || []);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    setSubjects(learner.subjects || []);
  }, [learner.id, (learner.subjects || []).join('|')]);

  const changed = [...subjects].sort().join('|') !== [...(learner.subjects || [])].sort().join('|');

  const save = async () => {
    setBusy(true);
    setProblem('');
    setMessage('');
    try {
      await lms.saveLearnerSubjects(learner, subjects, actor);
      setMessage(subjects.length ? 'Subjects saved. Subject group activities for these subjects reach this learner now.' : 'Subjects cleared. The learner still receives every activity set for their whole class.');
    } catch (error) {
      setProblem(friendlyAuthError(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section>
      <h3>Subjects taken</h3>
      <p className="muted small">
        Tick every subject {learner.fullName.split(' ')[0]} takes in {learner.grade ? gradeLabel(learner.grade) : 'their grade'}, including electives taught with another class.
        Teachers who set work for a subject group (for example {learner.grade ? gradeLabel(learner.grade) : 'Grade 8'} Agriculture) reach exactly the learners ticked for it.
      </p>
      <Alert tone="success" onDismiss={() => setMessage('')}>
        {message}
      </Alert>
      <Alert tone="error" onDismiss={() => setProblem('')}>
        {problem}
      </Alert>
      <fieldset className="checkbox-grid">
        <legend className="sr-only">Subjects taken</legend>
        {SUBJECTS.map((subject) => (
          <label key={subject} className="checkbox">
            <input
              type="checkbox"
              checked={subjects.includes(subject)}
              onChange={(event) => setSubjects((current) => (event.target.checked ? [...current, subject] : current.filter((item) => item !== subject)))}
            />
            {subject}
          </label>
        ))}
      </fieldset>
      <div className="button-row">
        <button type="button" className="button button--small" onClick={save} disabled={busy || !changed}>
          {busy ? 'Saving…' : 'Save subjects'}
        </button>
        {subjects.length > 0 && (
          <button type="button" className="button button--ghost button--small" onClick={() => setSubjects([])} disabled={busy}>
            Clear all
          </button>
        )}
      </div>
    </section>
  );
}

function LearnerAccountPanel({ learner, users, classes, portfolios, actor }) {
  const [form, setForm] = useState({
    classId: learner.classId || '',
    gender: learner.gender || '',
    admissionNo: learner.admissionNo || '',
    boarder: Boolean(learner.boarder)
  });
  const [card, setCard] = useState({ message: '' });
  const [problem, setProblem] = useState('');
  const [message, setMessage] = useState('');
  const [pick, setPick] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setForm({ classId: learner.classId || '', gender: learner.gender || '', admissionNo: learner.admissionNo || '', boarder: Boolean(learner.boarder) });
  }, [learner.id, learner.classId, learner.gender, learner.admissionNo, learner.boarder]);

  const held = portfolios.filter((portfolio) => portfolio.holderUid === learner.id);
  const eligible = portfolios.filter((portfolio) => portfolio.holderUid !== learner.id && (portfolio.gender === 'any' || portfolio.gender === learner.gender));
  const picked = portfolios.find((portfolio) => portfolio.id === pick);

  const run = async (task, success) => {
    setBusy(true);
    setProblem('');
    setMessage('');
    try {
      await task();
      if (success) setMessage(success);
    } catch (error) {
      setProblem(friendlyAuthError(error));
    } finally {
      setBusy(false);
    }
  };

  const saveDetails = () =>
    run(async () => {
      const targetClass = classes.find((item) => item.id === form.classId);
      // Moving class: drop the subjects the old class takes as a whole and add the new class's.
      const oldClass = classes.find((item) => item.id === learner.classId);
      const movedSubjects =
        targetClass && oldClass && targetClass.id !== oldClass.id
          ? [...new Set([...(learner.subjects || []).filter((subject) => !(oldClass.subjects || []).includes(subject)), ...(targetClass.subjects || [])])].sort()
          : learner.subjects || [];
      await lms.saveLearner(
        learner.id,
        {
          fullName: learner.fullName,
          classId: form.classId,
          className: targetClass ? targetClass.name : learner.className,
          grade: targetClass ? targetClass.grade : learner.grade,
          // Subject groups are per grade, so moving to another grade moves the learner's groups with them.
          subjects: movedSubjects,
          subjectIds: subjectIdsFor(targetClass ? targetClass.grade : learner.grade, movedSubjects),
          gender: form.gender,
          admissionNo: form.admissionNo.trim(),
          boarder: form.boarder
        },
        actor
      );
      await authRepository.updateUser(
        learner.id,
        { classId: form.classId, className: targetClass ? targetClass.name : learner.className, gender: form.gender, admissionNo: form.admissionNo.trim() },
        actor
      );
    }, 'Learner details saved.');

  const guardians = (learner.guardianUids || []).map((uid) => users.find((user) => user.uid === uid) || { uid, displayName: (learner.guardianNames || {})[uid] || uid });

  return (
    <div className="stack">
      <Alert tone="success" onDismiss={() => setMessage('')}>
        {message}
      </Alert>
      <Alert tone="error" onDismiss={() => setProblem('')}>
        {problem}
      </Alert>
      <section>
        <h3>Learner details</h3>
        <div className="form-grid form-grid--two">
          <Field label="Class">
            <select value={form.classId} onChange={(event) => setForm({ ...form, classId: event.target.value })}>
              {classes.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Gender">
            <select value={form.gender} onChange={(event) => setForm({ ...form, gender: event.target.value })}>
              <option value="">Not recorded</option>
              {GENDERS.map((gender) => (
                <option key={gender.id} value={gender.id}>
                  {gender.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Admission number">
            <input value={form.admissionNo} onChange={(event) => setForm({ ...form, admissionNo: event.target.value })} />
          </Field>
          <label className="checkbox">
            <input type="checkbox" checked={form.boarder} onChange={(event) => setForm({ ...form, boarder: event.target.checked })} />
            Boarder (stays in the hostel)
          </label>
        </div>
        <button type="button" className="button button--small" onClick={saveDetails} disabled={busy}>
          Save learner details
        </button>
        <p className="muted small">Guardians: {guardians.length ? guardians.map((guardian) => guardian.displayName).join(', ') : 'none linked'}</p>
      </section>

      <LearnerSubjects learner={learner} actor={actor} />

      <section className="lrc-panel">
        <div className="section-head">
          <h3>Learner Representative Council</h3>
          <label className="switch">
            <input
              type="checkbox"
              checked={Boolean(learner.lrcMember)}
              disabled={busy}
              onChange={(event) =>
                run(
                  () => lms.setLrcMembership(learner, event.target.checked, portfolios, actor),
                  event.target.checked ? `${learner.fullName} is now an LRC member. Give them a portfolio below.` : `${learner.fullName} removed from the LRC.`
                )
              }
            />
            <span>{learner.lrcMember ? 'LRC member' : 'Not on the LRC'}</span>
          </label>
        </div>
        {learner.lrcMember && (
          <>
            {!learner.gender && <Alert tone="warning">Record this learner's gender above to see the portfolios for girls or boys.</Alert>}
            <p className="muted small">Portfolios held:</p>
            <div className="chip-row">
              {held.length === 0 && <span className="muted small">No portfolio yet (shown as “Council member”).</span>}
              {held.map((portfolio) => (
                <span key={portfolio.id} className="tag tag--removable">
                  {portfolioLabel(portfolio)}
                  <button type="button" aria-label={`Remove ${portfolioLabel(portfolio)}`} onClick={() => run(() => lms.removeLrcPortfolio(learner.id, portfolio.id, portfolios, actor), 'Portfolio removed.')}>
                    ×
                  </button>
                </span>
              ))}
            </div>
            <div className="toolbar">
              <select value={pick} onChange={(event) => setPick(event.target.value)} aria-label="Give a portfolio">
                <option value="">Give a portfolio…</option>
                {eligible.map((portfolio) => (
                  <option key={portfolio.id} value={portfolio.id}>
                    {portfolioLabel(portfolio)}
                    {portfolio.holderUid ? ` — held by ${portfolio.holderName}` : ''}
                  </option>
                ))}
              </select>
              {picked && !picked.holderUid && (
                <button type="button" className="button button--small" disabled={busy} onClick={() => run(() => lms.assignLrcPortfolio(learner, picked.id, portfolios, actor), `${portfolioLabel(picked)} given to ${learner.fullName}.`).then(() => setPick(''))}>
                  Give portfolio
                </button>
              )}
              {picked && picked.holderUid && (
                <ConfirmButton
                  className="button button--small"
                  confirmText={`Move from ${picked.holderName}?`}
                  onConfirm={() => run(() => lms.assignLrcPortfolio(learner, picked.id, portfolios, actor, { transfer: true }), `${portfolioLabel(picked)} moved to ${learner.fullName}.`).then(() => setPick(''))}
                >
                  Move it to {learner.fullName.split(' ')[0]}
                </ConfirmButton>
              )}
            </div>
            {eligible.length === 0 && <p className="muted small">No matching portfolios. Create them under “LRC” in the menu.</p>}
            <div className="form-grid form-grid--two">
              <Field label="LRC card photo">
                <input
                  type="file"
                  accept="image/*"
                  onChange={async (event) => {
                    const file = event.target.files[0];
                    event.target.value = '';
                    if (!file) return;
                    run(async () => {
                      const photo = await lms.uploadPublicMedia('lrc', file);
                      await lms.saveLrcCard(learner.id, { photoURL: photo.url });
                    }, 'Photo saved to the public LRC card.');
                  }}
                />
              </Field>
              <Field label="Short message on the LRC page (optional)">
                <div className="input-with-button">
                  <input maxLength={240} value={card.message} onChange={(event) => setCard({ message: event.target.value })} />
                  <button type="button" className="button button--ghost button--small" onClick={() => run(() => lms.saveLrcCard(learner.id, { message: card.message }), 'Message saved.')}>
                    Save
                  </button>
                </div>
              </Field>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

export function AccountEditor({ user, users, learners, classes, portfolios, actor, onClose }) {
  const roles = rolesOf(user);
  const isLearnerAccount = roles.includes(ROLES.LEARNER) || (roles.includes(ROLES.DISABLED) && (user.rolesBeforeDisable || []).includes(ROLES.LEARNER));
  const principal = isPrincipalActor(actor);
  const privilegedTarget = roles.includes(ROLES.PRINCIPAL) || roles.includes(ROLES.ADMIN) || (user.rolesBeforeDisable || []).some((role) => role === ROLES.PRINCIPAL || role === ROLES.ADMIN);
  const locked = privilegedTarget && !principal;
  const [draft, setDraft] = useState({
    roles: roles.filter((role) => role !== ROLES.DISABLED),
    designations: user.designations || [],
    subjects: user.subjects || [],
    department: user.department || '',
    position: '',
    phone: user.phone || ''
  });
  const [linkPick, setLinkPick] = useState('');
  const [problem, setProblem] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const learnerRecord = learners.find((learner) => learner.id === user.uid);
  const children = learners.filter((learner) => (learner.guardianUids || []).includes(user.uid));

  const run = async (task, success) => {
    setBusy(true);
    setProblem('');
    setMessage('');
    try {
      await task();
      if (success) setMessage(success);
    } catch (error) {
      setProblem(friendlyAuthError(error));
    } finally {
      setBusy(false);
    }
  };

  const saveStaff = () =>
    run(
      () =>
        authRepository.saveAccount(
          user,
          { roles: draft.roles, designations: draft.designations, subjects: draft.subjects, department: draft.department, phone: draft.phone, position: draft.position || undefined },
          actor
        ),
      'Account saved.'
    );

  const disabled = roles.includes(ROLES.DISABLED);

  return (
    <Modal open title={user.displayName} onClose={onClose} wide>
      <div className="account-editor">
        <div className="account-editor__head">
          <Avatar name={user.displayName} photoURL={user.photoURL} size={56} />
          <div>
            <strong>{user.displayName}</strong>
            <span className="muted small block">{[user.username, usesInventedAddress(user.email) ? 'no Google email for a forgotten password' : user.email].filter(Boolean).join(' · ')}</span>
            <span className="small">
              {roles.map((role) => (
                <span key={role} className="tag">
                  {ROLE_LABELS[role]}
                </span>
              ))}
            </span>
          </div>
        </div>
        <Alert tone="success" onDismiss={() => setMessage('')}>
          {message}
        </Alert>
        <Alert tone="error" onDismiss={() => setProblem('')}>
          {problem}
        </Alert>
        {locked && <Alert tone="info">Only the principal can change principal or administrator accounts.</Alert>}

        {disabled ? (
          <Alert tone="warning">
            This account is disabled and cannot sign in.{' '}
            {!locked && (
              <button
                type="button"
                className="link-button"
                onClick={() => run(() => authRepository.saveAccount(user, { roles: user.rolesBeforeDisable && user.rolesBeforeDisable.length ? user.rolesBeforeDisable : [isLearnerAccount ? ROLES.LEARNER : ROLES.TEACHER] }, actor), 'Account re-enabled.')}
              >
                Re-enable it
              </button>
            )}
          </Alert>
        ) : isLearnerAccount ? (
          learnerRecord ? (
            <LearnerAccountPanel learner={learnerRecord} users={users} classes={classes} portfolios={portfolios} actor={actor} />
          ) : (
            <Alert tone="warning">The learner record for this account is missing.</Alert>
          )
        ) : (
          <div className="form-grid form-grid--two">
            <RolePicker value={draft.roles} onChange={(value) => setDraft({ ...draft, roles: value })} actor={actor} lockedPrivileged={locked} />
            <DesignationPicker value={draft.designations} onChange={(value) => setDraft({ ...draft, designations: value })} />
            <Field label="Phone">
              <input value={draft.phone} disabled={locked} onChange={(event) => setDraft({ ...draft, phone: event.target.value })} />
            </Field>
            <Field label="Title shown on the website (optional)" hint="Leave empty to keep the current title.">
              <input value={draft.position} disabled={locked} onChange={(event) => setDraft({ ...draft, position: event.target.value })} />
            </Field>
            {mayTeach(draft.roles) && (
              <>
                <DepartmentPicker value={draft.department} onChange={(value) => setDraft({ ...draft, department: value })} />
                <SubjectPicker value={draft.subjects} onChange={(value) => setDraft({ ...draft, subjects: value })} />
              </>
            )}
            <div className="span-all">
              <button type="button" className="button" onClick={saveStaff} disabled={busy || locked}>
                Save roles and positions
              </button>
            </div>

            {draft.roles.includes(ROLES.PARENT) && roles.includes(ROLES.PARENT) && (
              <section className="span-all">
                <h3>Children at Okatana</h3>
                <div className="chip-row">
                  {children.length === 0 && <span className="muted small">No children linked yet.</span>}
                  {children.map((child) => (
                    <span key={child.id} className="tag tag--removable">
                      {child.fullName} ({child.className})
                      <button type="button" aria-label={`Unlink ${child.fullName}`} onClick={() => run(() => authRepository.unlinkParentFromLearner(user, child, actor), 'Child unlinked.')}>
                        ×
                      </button>
                    </span>
                  ))}
                </div>
                <div className="toolbar">
                  <select value={linkPick} onChange={(event) => setLinkPick(event.target.value)} aria-label="Link a child">
                    <option value="">Link a child…</option>
                    {learners
                      .filter((learner) => !(learner.guardianUids || []).includes(user.uid))
                      .map((learner) => (
                        <option key={learner.id} value={learner.id}>
                          {learner.fullName} — {learner.className}
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    className="button button--small"
                    disabled={!linkPick || busy}
                    onClick={() => {
                      const learner = learners.find((item) => item.id === linkPick);
                      run(() => authRepository.linkParentToLearner(user, learner, actor), `${learner.fullName} linked.`).then(() => setLinkPick(''));
                    }}
                  >
                    Link
                  </button>
                </div>
              </section>
            )}
            {draft.roles.includes(ROLES.PARENT) && !roles.includes(ROLES.PARENT) && <p className="span-all muted small">Save first, then link this person's children.</p>}
          </div>
        )}

        {!disabled && !locked && user.uid !== actor.uid && (
          <div className="account-editor__danger">
            <ConfirmButton className="button button--ghost button--small" confirmText="Disable this account?" onConfirm={() => run(() => authRepository.saveAccount(user, { roles: [ROLES.DISABLED] }, actor), 'Account disabled.')}>
              Disable account
            </ConfirmButton>
            <span className="muted small">The person can no longer sign in. Their records are kept and the account can be re-enabled.</span>
          </div>
        )}
      </div>
    </Modal>
  );
}

export default function AccountsManager({ users, learners, classes, actor, onManage, extra }) {
  return (
    <div className="stack">
      <CreateAccountForm classes={classes} learners={learners} actor={actor} />
      {extra}
      <AccountsTable users={users} learners={learners} onManage={onManage} />
    </div>
  );
}
