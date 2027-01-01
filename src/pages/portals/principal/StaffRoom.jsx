import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Avatar, ConfirmButton, EmptyState, Field, Modal, Spinner } from '../../../components/ui.jsx';
import Icon from '../../../components/Icon.jsx';
import Sign from '../../../components/Sign.jsx';
import PhotoStudio from '../../../components/PhotoStudio.jsx';
import { StaffTile } from '../../../components/StaffTiles.jsx';
import { DesignationPicker } from '../admin/AccountsManager.jsx';
import { friendlyAuthError } from '../../../services/authService.js';
import { SUBJECTS } from '../../../services/lmsService.js';
import { DEPARTMENTS, ROLES, STAFF_TYPE_LABELS, designationLabel, rolesOf, staffTypeFor } from '../../../services/roles.js';
import { accountOf, showCode, staffAccounts } from '../../../services/staffAccounts.js';
import { KINDS, POSTS, REASONS, designationsOf, effectsOf, firstName, loadTimetables, placeOf, problemsOf, readyToHandOver, staffChanges } from '../../../services/staffChanges.js';
import { staffDirectory } from '../../../services/staffDirectory.js';
import { staffMail } from '../../../services/staffMail.js';
import { slipMessage } from '../../../utils/staffSlips.js';
import { formatDate } from '../../../utils/exportHelper.js';

const STAFF = [ROLES.PRINCIPAL, ROLES.ADMIN, ROLES.TEACHER, ROLES.HOSTEL];
const BLANK = { name: '', role: ROLES.TEACHER, designations: [], department: '', subjects: [], classTeacher: '', qualifications: '', bio: '', schoolEmail: '', phone: '', startsOn: '', photo: '' };
const isTop = (person, account) => person.position === 'Principal' || (account && rolesOf(account).some((role) => role === ROLES.PRINCIPAL));

/** The work of a teacher who left goes to the new teacher as soon as that teacher has an account. Runs while the principal's hub is open. */
export function useStaffHandOver(users, actor, on) {
  const [roster, setRoster] = useState([]);
  const [changes, setChanges] = useState([]);
  const busy = useRef(new Set());
  useEffect(() => (on ? staffAccounts.subscribeRoster(setRoster, () => {}) : undefined), [on]);
  useEffect(() => (on ? staffChanges.subscribe(setChanges, () => {}) : undefined), [on]);
  useEffect(() => {
    if (!on) return;
    readyToHandOver(changes, roster, users)
      .filter(({ change }) => !busy.current.has(change.id))
      .forEach(({ change, uid }) => {
        busy.current.add(change.id);
        staffChanges.handOver(change, uid, actor).catch((error) => console.warn('The work was not handed over yet:', error.message));
      });
  }, [on, changes, roster, users, actor]);
  return changes.filter((change) => change.state === 'draft').length;
}

// ===========================================================================
// The form: a correction, a replacement or a new member of staff
// ===========================================================================

function Part({ icon, title, hint, children }) {
  return (
    <fieldset className="staff-part">
      <legend>
        <Sign icon={icon} size={40} />
        {title}
      </legend>
      {hint && <p className="muted small staff-part__hint">{hint}</p>}
      <div className="form-grid form-grid--two">{children}</div>
    </fieldset>
  );
}

const asTile = (form) => {
  const roles = [form.role === ROLES.PRINCIPAL ? ROLES.PRINCIPAL : form.role];
  return {
    id: 'preview',
    displayName: form.name.trim() || 'Name of the person',
    position: form.role === ROLES.PRINCIPAL ? 'Principal' : form.designations.length ? designationLabel(form.designations[0]) : form.role === ROLES.HOSTEL ? 'Hostel staff' : form.role === 'office' ? 'School office' : 'Teacher',
    designations: form.designations,
    department: form.department,
    subjects: form.role === ROLES.TEACHER || form.role === ROLES.PRINCIPAL ? form.subjects : [],
    staffType: staffTypeFor(roles, form.designations),
    classes: form.role === ROLES.TEACHER && form.classTeacher ? [form.classTeacher.toUpperCase()] : [],
    photo: form.photo,
    photoURL: form.photo || form.photoURL || ''
  };
};

/**
 * draft: { kind: 'edit' | 'replacement' | 'new', old, person, reason, lastDay, note, … }
 */
function StaffForm({ draft, data, busy, onSave, onPublish, onEdit, onClose }) {
  const [form, setForm] = useState(draft);
  const [timetables, setTimetables] = useState(null);
  const editing = form.kind === 'edit';
  const { person, old } = form;
  const setPerson = (values) => setForm((now) => ({ ...now, person: { ...now.person, ...values } }));
  const field = (name) => ({ value: person[name] || '', onChange: (event) => setPerson({ [name]: event.target.value }) });
  const teaches = person.role === ROLES.TEACHER;
  const top = person.role === ROLES.PRINCIPAL;

  useEffect(() => {
    if (!old) return undefined;
    let live = true;
    loadTimetables().then((found) => live && setTimetables(found)).catch(() => {});
    return () => { live = false; };
  }, [Boolean(old)]);

  const effects = editing ? [] : effectsOf(form, { ...data, timetables });
  const problems = editing ? (person.name.trim() ? [] : ['Type the name.']) : problemsOf(form);
  const first = firstName(old?.name);
  const title = editing ? `Details of ${draft.person.name}` : old ? `Replacement for ${old.name}` : 'New member of staff';

  return (
    <form
      className="staff-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (editing) onEdit(form);
      }}
    >
      <header className="staff-form__head">
        <button type="button" className="staff-form__back" onClick={onClose}><Icon name="arrow-left" size={18} />All staff members</button>
        <h2>{title}</h2>
        {old && !editing && (
          <div className="staff-swap">
            <span className="staff-swap__one is-leaving"><Avatar name={old.name} photoURL={old.photo} size={56} /><span><strong>{old.name}</strong><small>{form.leftId ? 'Left the school' : 'Leaves'}</small></span></span>
            <Icon name="arrow-right" size={26} />
            <span className="staff-swap__one"><Avatar name={person.name || '?'} photoURL={person.photo} size={56} /><span><strong>{person.name.trim() || 'The new person'}</strong><small>Comes in the same place</small></span></span>
          </div>
        )}
      </header>

      <div className="staff-form__body">
        <div className="staff-form__parts">
          {old && !editing && (
            <Part icon="user-minus" title={`Why ${first} left`} hint="Only the principal and the school office can see this.">
              <Field label="Reason">
                <select value={form.reason || ''} onChange={(event) => setForm({ ...form, reason: event.target.value })}>
                  <option value="">Choose</option>
                  {REASONS.map((reason) => <option key={reason}>{reason}</option>)}
                </select>
              </Field>
              <Field label="Last day">
                <input type="date" value={form.lastDay || ''} onChange={(event) => setForm({ ...form, lastDay: event.target.value })} />
              </Field>
              <Field label="Note (optional)" className="span-all">
                <input value={form.note || ''} onChange={(event) => setForm({ ...form, note: event.target.value })} />
              </Field>
            </Part>
          )}

          <Part icon="identification-card" title={editing ? 'Name and work' : 'The new person'} hint={old && !editing ? `The work of ${first} is filled in already. Change only what is different.` : undefined}>
            <Field label="Name and surname" hint="As it should stand on the website.">
              <input required autoComplete="off" {...field('name')} />
            </Field>
            {!top && (
              <Field label="Works as" hint={person.role === 'office' ? 'Shown on the staff page. Needs no account.' : undefined}>
                <select {...field('role')} disabled={editing && form.hasAccount}>
                  {KINDS.map((kind) => <option key={kind.id} value={kind.id}>{kind.label}</option>)}
                </select>
              </Field>
            )}
            {(teaches || top) && (
              <>
                {!top && (
                  <Field label="Department">
                    <select {...field('department')}>
                      <option value="">Not chosen</option>
                      {DEPARTMENTS.map((name) => <option key={name}>{name}</option>)}
                    </select>
                  </Field>
                )}
                {teaches && (
                  <Field label="Class teacher of">
                    <select value={data.classes.find((item) => item.name.toUpperCase() === (person.classTeacher || '').toUpperCase())?.name || person.classTeacher || ''} onChange={(event) => setPerson({ classTeacher: event.target.value })}>
                      <option value="">No class</option>
                      {[...new Set([...data.classes.map((item) => item.name), ...(person.classTeacher ? [person.classTeacher] : [])])].map((name) => <option key={name}>{name}</option>)}
                    </select>
                  </Field>
                )}
                <fieldset className="span-all checkbox-grid">
                  <legend>Subjects</legend>
                  {[...new Set([...SUBJECTS, ...person.subjects])].map((subject) => (
                    <label key={subject} className="checkbox">
                      <input type="checkbox" checked={person.subjects.includes(subject)} onChange={(event) => setPerson({ subjects: event.target.checked ? [...person.subjects, subject] : person.subjects.filter((item) => item !== subject) })} />
                      {subject}
                    </label>
                  ))}
                </fieldset>
              </>
            )}
            <DesignationPicker value={person.designations} onChange={(designations) => setPerson({ designations })} />
          </Part>

          <Part icon="camera" title="Photo">
            <div className="span-all">
              <PhotoStudio key={draft.key || draft.id || 'new'} name={person.name} photo={draft.person.photo || (editing ? draft.person.photoURL : '')} onChange={({ photo, large }) => setForm((now) => ({ ...now, person: { ...now.person, photo, photoURL: '' }, photoLarge: large }))} />
              {!editing && person.photo && (
                <label className="checkbox staff-form__agree">
                  <input type="checkbox" checked={Boolean(form.photoAgreed)} onChange={(event) => setForm({ ...form, photoAgreed: event.target.checked })} />
                  {person.name.trim() || 'The person'} agrees that this photo is shown on the public website.
                </label>
              )}
            </div>
          </Part>

          <Part icon="file-text" title="More on the card (optional)">
            <Field label="Qualifications" hint="For example BEd (Honours), University of Namibia">
              <input {...field('qualifications')} />
            </Field>
            <Field label="A few words" hint="Shown on the staff page.">
              <input maxLength={240} {...field('bio')} />
            </Field>
          </Part>

          <Part icon="envelope-simple" title="Contact" hint={editing ? undefined : 'The phone number and the first day stay in the office. They are not shown on the website.'}>
            {person.role !== 'office' && (
              <Field label="School email" hint="The personal code for the first sign-in goes here. The mailbox must exist on okatanass.com.">
                <input type="email" placeholder="name@okatanass.com" {...field('schoolEmail')} disabled={editing && form.hasAccount} />
              </Field>
            )}
            {!editing && (
              <>
                <Field label="Phone (optional)"><input type="tel" {...field('phone')} /></Field>
                <Field label="First day (optional)"><input type="date" {...field('startsOn')} /></Field>
              </>
            )}
          </Part>
        </div>

        <aside className="staff-form__side">
          <p className="staff-form__label">On the website</p>
          <div className="staff-form__tile"><StaffTile person={asTile(person)} timetable={null} onSelect={() => {}} /></div>
          {!editing && (
            <div className="staff-effects">
              <p className="staff-form__label">When you publish</p>
              <ul>
                {effects.map((item) => <li key={item.text} className={item.tone ? `is-${item.tone}` : ''}><Icon name={item.icon} size={22} />{item.text}</li>)}
                {old?.uid && teaches && (
                  <li className="staff-effects__choice">
                    <label className="checkbox">
                      <input type="checkbox" checked={form.handOver !== false} onChange={(event) => setForm({ ...form, handOver: event.target.checked })} />
                      Give the classes, marks and tasks of {first} in the Teacher Hub to the new teacher, at the first sign-in.
                    </label>
                  </li>
                )}
              </ul>
            </div>
          )}
        </aside>
      </div>

      <footer className="staff-form__foot">
        {problems.length > 0 && <p className="staff-form__missing"><Icon name="info" size={20} />{problems[0]}{problems.length > 1 ? ` (and ${problems.length - 1} more)` : ''}</p>}
        <div className="button-row">
          {editing ? (
            <button type="submit" className="button" disabled={busy || problems.length > 0}>{busy ? 'Saving…' : 'Save everywhere'}</button>
          ) : (
            <>
              <ConfirmButton className="button" confirmText={old ? `Publish? ${person.name.trim()} takes the place of ${old.name} in the whole system.` : `Publish ${person.name.trim()} on the website?`} disabled={busy || problems.length > 0} onConfirm={() => onPublish(form)}>
                {busy ? 'Publishing…' : 'Publish'}
              </ConfirmButton>
              <button type="button" className="button button--ghost" disabled={busy} onClick={() => onSave(form)}>Save as draft</button>
            </>
          )}
          <button type="button" className="button button--ghost" disabled={busy} onClick={onClose}>Cancel</button>
        </div>
      </footer>
    </form>
  );
}

// ===========================================================================
// A position without a person: it waits for somebody, or it was removed
// ===========================================================================

const plainPosition = (old) => [(old.position || 'Teacher').split(' — ')[0], old.subjects?.join(', ') || old.department].filter(Boolean).join(', ');
const advertOf = (change) => (change.advertised ? `Advertised${change.closing ? `, applications until ${formatDate(change.closing)}` : ''}` : 'Not advertised yet');

function PostFields({ value, onChange }) {
  return (
    <fieldset className="post-fields">
      <legend>What happens with the position?</legend>
      <div className="post-fields__kinds">
        {POSTS.map((kind) => (
          <label key={kind.id} className={value.post === kind.id ? 'is-chosen' : ''}>
            <input type="radio" name="post" checked={value.post === kind.id} onChange={() => onChange({ post: kind.id })} />
            <Sign icon={kind.icon} size={40} tone={kind.id === 'removed' ? 'slate' : 'gold'} />
            <span><strong>{kind.label}</strong><small>{kind.text}</small></span>
          </label>
        ))}
      </div>
      {value.post === 'vacant' && (
        <div className="form-grid form-grid--two">
          <label className="checkbox">
            <input type="checkbox" checked={Boolean(value.advertised)} onChange={(event) => onChange({ advertised: event.target.checked })} />
            The position is advertised
          </label>
          {value.advertised && (
            <Field label="Applications until (optional)" hint="Shown on the website.">
              <input type="date" value={value.closing || ''} onChange={(event) => onChange({ closing: event.target.value })} />
            </Field>
          )}
        </div>
      )}
      {value.post === 'removed' && (
        <div className="form-grid form-grid--two">
          <Field label="Removed from (optional)">
            <input type="date" value={value.removedOn || ''} onChange={(event) => onChange({ removedOn: event.target.value })} />
          </Field>
          <Field label="Letter or reference (optional)" hint="Only the office can see this.">
            <input value={value.removedRef || ''} onChange={(event) => onChange({ removedRef: event.target.value })} />
          </Field>
        </div>
      )}
    </fieldset>
  );
}

function PostDialog({ change, busy, onFill, onSave, onClose }) {
  const [form, setForm] = useState({ post: change.post || '', advertised: change.advertised, closing: change.closing, removedOn: change.removedOn, removedRef: change.removedRef });
  const same = ['post', 'advertised', 'closing', 'removedOn', 'removedRef'].every((key) => (form[key] || '') === (change[key] || ''));
  return (
    <Modal open title={`The position of ${change.old.name}`} onClose={onClose}>
      <form className="stack" onSubmit={(event) => { event.preventDefault(); onSave(form); }}>
        <p className="muted">{plainPosition(change.old)}{change.old.classNames?.length ? `. Class teacher of ${change.old.classNames.join(', ')}` : ''}</p>
        {change.post !== 'removed' && (
          <button type="button" className="staff-room__add" onClick={onFill}>
            <Icon name="user-plus" size={34} />
            <span><strong>Add the replacement</strong><small>The new person is recruited</small></span>
          </button>
        )}
        <PostFields value={form} onChange={(values) => setForm({ ...form, ...values })} />
        <div className="button-row">
          <button type="submit" className="button" disabled={busy || !form.post || same}>{busy ? 'Saving…' : 'Save'}</button>
          <button type="button" className="button button--ghost" onClick={onClose}>Close</button>
        </div>
      </form>
    </Modal>
  );
}

// ===========================================================================
// One person: what happens with them
// ===========================================================================

function PersonChoices({ person, account, locked, busy, data, onEdit, onReplace, onLeave, onClose }) {
  const [leaving, setLeaving] = useState(null);
  const [timetables, setTimetables] = useState(null);
  const first = firstName(person.displayName);
  const begin = () => {
    setLeaving({ reason: '', lastDay: '', note: '', post: '' });
    loadTimetables().then(setTimetables).catch(() => {});
  };
  const old = useMemo(() => staffChanges.snapshot(person, account, data.rosterOf(person), data.classes), [person, account, data]);
  return (
    <Modal open title={person.displayName} onClose={onClose}>
      <div className="staff-choice__who">
        <Avatar name={person.displayName} photoURL={person.photoURL} size={84} />
        <p>
          <strong>{(person.position || 'Teacher').split(' — ')[0]}</strong>
          {[person.department, person.subjects?.join(', '), person.classes?.length ? `Class teacher of ${person.classes.join(', ')}` : ''].filter(Boolean).map((line) => <span key={line}>{line}</span>)}
        </p>
      </div>
      {leaving ? (
        <form
          className="stack"
          onSubmit={(event) => {
            event.preventDefault();
            onLeave({ kind: 'left', old, ...leaving });
          }}
        >
          <div className="form-grid form-grid--two">
            <Field label={`Why ${first} left`} hint="Only the office can see this.">
              <select required value={leaving.reason} onChange={(event) => setLeaving({ ...leaving, reason: event.target.value })}>
                <option value="">Choose</option>
                {REASONS.map((reason) => <option key={reason}>{reason}</option>)}
              </select>
            </Field>
            <Field label="Last day">
              <input type="date" value={leaving.lastDay} onChange={(event) => setLeaving({ ...leaving, lastDay: event.target.value })} />
            </Field>
          </div>
          <PostFields value={leaving} onChange={(values) => setLeaving({ ...leaving, ...values, ...(values.post === 'removed' && !leaving.reason ? { reason: 'Position removed by the government' } : {}) })} />
          <div className="staff-effects">
            <p className="staff-form__label">What changes</p>
            <ul>{effectsOf({ kind: 'left', old, post: leaving.post }, { ...data, timetables }).map((item) => <li key={item.text} className={item.tone ? `is-${item.tone}` : ''}><Icon name={item.icon} size={22} />{item.text}</li>)}</ul>
          </div>
          <div className="button-row">
            <button type="submit" className="button" disabled={busy || !leaving.reason || !leaving.post}>{busy ? 'Saving…' : `${first} left the school`}</button>
            <button type="button" className="button button--ghost" onClick={() => setLeaving(null)}>Back</button>
          </div>
        </form>
      ) : (
        <>
          <div className="staff-choice">
            <button type="button" onClick={onEdit}><Icon name="pencil-simple" size={34} /><strong>Correct the details</strong><span>Name, subjects, class, photo</span></button>
            {!locked && <button type="button" onClick={() => onReplace(old)}><Icon name="user-switch" size={34} /><strong>Add a replacement</strong><span>{first} left, somebody takes this place</span></button>}
            {!locked && <button type="button" onClick={begin}><Icon name="user-minus" size={34} /><strong>Left the school</strong><span>The position waits, or was removed</span></button>}
          </div>
          {locked && <p className="muted small">{locked}</p>}
        </>
      )}
    </Modal>
  );
}

// ===========================================================================
// The section
// ===========================================================================

const VIEWS = [['here', 'Working here'], ['posts', 'Positions'], ['drafts', 'Drafts'], ['left', 'Left the school']];

/** Everybody who works at the school: correct, replace, say goodbye, welcome. `task` opens a form directly ({ edit: rosterId } or { add: true }). */
export default function StaffRoom({ users, classes, board, actor, task, onTaskDone }) {
  const [people, setPeople] = useState(null);
  const [roster, setRoster] = useState([]);
  const [codes, setCodes] = useState([]);
  const [changes, setChanges] = useState([]);
  const [view, setView] = useState('here');
  const [search, setSearch] = useState('');
  const [chosen, setChosen] = useState(null);
  const [draft, setDraft] = useState(null);
  const [place, setPlace] = useState(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  const [welcome, setWelcome] = useState(null);
  const top = useRef(null);
  const failed = (error) => setNote({ tone: 'error', text: friendlyAuthError(error) });

  useEffect(() => staffDirectory.subscribePeople(setPeople), []);
  useEffect(() => staffAccounts.subscribeRoster(setRoster, failed), []);
  useEffect(() => staffAccounts.subscribeCodes(setCodes, () => setCodes([])), []);
  useEffect(() => staffChanges.subscribe(setChanges, failed), []);
  useEffect(() => { if (note || welcome) top.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, [note, welcome]);

  const rosterOf = (person) => roster.find((item) => item.id === (person.rosterId || person.id)) || null;
  const data = useMemo(() => ({ users, classes, board, roster, codes, rosterOf }), [users, classes, board, roster, codes]);
  const accountFor = (person) => users.find((user) => user.uid === person.id) || (rosterOf(person) && accountOf(rosterOf(person), users)) || null;

  // Staff accounts that are hidden on the website are still members of staff.
  const everybody = useMemo(() => {
    if (!people) return null;
    const hidden = users
      .filter((user) => rolesOf(user).some((role) => STAFF.includes(role)) && !people.some((person) => person.id === user.uid))
      .map((user) => ({ id: user.uid, displayName: user.displayName || user.email, position: rolesOf(user).includes(ROLES.PRINCIPAL) ? 'Principal' : (user.designations || []).map(designationLabel)[0] || (rolesOf(user).includes(ROLES.TEACHER) ? 'Teacher' : rolesOf(user).includes(ROLES.HOSTEL) ? 'Hostel staff' : 'School office'), designations: user.designations || [], department: user.department || '', subjects: user.subjects || [], classes: classes.filter((item) => item.classTeacherUid === user.uid).map((item) => item.name), photoURL: user.photoURL || '', staffType: staffTypeFor(rolesOf(user), user.designations || []), hidden: true }));
    return [...people, ...hidden];
  }, [people, users, classes]);

  const editDraft = (person) => {
    const account = accountFor(person);
    const item = rosterOf(person);
    return {
      kind: 'edit',
      key: person.id,
      source: person,
      hasAccount: Boolean(account),
      person: {
        ...BLANK,
        name: person.displayName,
        role: isTop(person, account) ? ROLES.PRINCIPAL : account ? (rolesOf(account).includes(ROLES.TEACHER) ? ROLES.TEACHER : rolesOf(account).includes(ROLES.HOSTEL) ? ROLES.HOSTEL : 'office') : item?.role || ROLES.TEACHER,
        designations: account?.designations?.length ? account.designations : item ? designationsOf(item) : person.designations || [],
        department: person.department || '',
        subjects: person.subjects || [],
        classTeacher: person.classes?.[0] || '',
        qualifications: person.qualifications || '',
        bio: person.bio || '',
        schoolEmail: account?.schoolEmail || item?.schoolEmail || '',
        photo: person.photo || '',
        photoId: person.photoId || '',
        photoURL: person.photoURL || ''
      }
    };
  };
  const replaceDraft = (old, more = {}) => {
    return {
      kind: 'replacement',
      key: `for-${old.rosterId || old.uid}`,
      old,
      reason: '',
      lastDay: '',
      note: '',
      handOver: true,
      ...more,
      person: { ...BLANK, ...placeOf(old) }
    };
  };
  const fillPost = (change) => replaceDraft(change.old, { leftId: change.id, label: change.label || '', reason: change.reason, lastDay: change.lastDay || '', note: change.note || '' });

  // Somebody came from “Teacher accounts” to change one person, or to add one.
  useEffect(() => {
    if (!task || !everybody) return;
    if (task.add) setDraft({ kind: 'new', key: 'new', person: BLANK });
    const person = task.edit && everybody.find((item) => item.rosterId === task.edit || item.id === task.edit);
    if (person) setDraft(editDraft(person));
    onTaskDone();
  }, [task, everybody]);

  const run = async (work) => {
    setBusy(true);
    setNote(null);
    try {
      return (await work()) || true;
    } catch (error) {
      failed(error);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const publish = async (change) => {
    const id = await run(() => staffChanges.publish(change, data, actor));
    if (!id) return;
    setDraft(null);
    setChosen(null);
    setView('here');
    if (change.person) setWelcome({ id, name: change.person.name.trim(), old: change.old?.name || '', office: change.person.role === 'office', email: change.person.schoolEmail.trim().toLowerCase() });
    else {
      setView('posts');
      setNote({ tone: 'success', text: `${change.old.name} is not shown on the website any more, and cannot sign in to the staff hubs. ${change.post === 'removed' ? 'The position is kept below as removed.' : 'The position now waits for a replacement. Press it when the new person is recruited.'}` });
    }
  };
  const giveCode = () =>
    run(async () => {
      const person = roster.find((item) => item.id === welcome.id);
      if (!person) throw new Error('The list is still loading. Try again in a moment.');
      const known = codes.find((code) => code.personId === person.id)?.id;
      const code = known || (await staffAccounts.makeCodes([person]))[person.id];
      setWelcome((now) => ({ ...now, code, person }));
      if (!welcome.email) return;
      const { failed: missed } = await staffMail.send([code]);
      if (missed.length) throw new Error(`The code is made, but it was not emailed: ${missed[0].reason}`);
      setWelcome((now) => ({ ...now, code, person, mailed: true }));
    });

  if (!everybody) return <Spinner label="Loading the staff" />;

  if (draft) {
    return (
      <div className="stack">
        <div ref={top}><Alert tone={note?.tone} onDismiss={() => setNote(null)}>{note?.text}</Alert></div>
        <StaffForm
          key={draft.key || draft.id}
          draft={draft}
          data={data}
          busy={busy}
          onClose={() => { setDraft(null); setNote(null); }}
          onPublish={publish}
          onSave={async (form) => {
            const { key, ...change } = form;
            if (await run(() => staffChanges.saveDraft(change, actor))) { setDraft(null); setView('drafts'); setNote({ tone: 'success', text: 'Saved as a draft. Nothing has changed on the website yet.' }); }
          }}
          onEdit={async (form) => {
            const ok = await run(() => staffChanges.edit({ person: form.source, rosterItem: rosterOf(form.source), account: accountFor(form.source), form: form.person, photoLarge: form.photoLarge }, data, actor));
            if (ok) { setDraft(null); setNote({ tone: 'success', text: `The details of ${form.person.name.trim()} are corrected everywhere.` }); }
          }}
        />
      </div>
    );
  }

  const drafts = changes.filter((change) => change.state === 'draft');
  const gone = changes.filter((change) => change.state === 'published' && change.old);
  const openPosts = gone.filter((change) => !change.person && change.post !== 'removed');
  const removedPosts = gone.filter((change) => !change.person && change.post === 'removed');
  const wanted = search.trim().toLowerCase();
  const shown = everybody.filter((person) => !wanted || `${person.displayName} ${person.position} ${person.department} ${(person.subjects || []).join(' ')} ${(person.classes || []).join(' ')}`.toLowerCase().includes(wanted));
  const groups = Object.entries(STAFF_TYPE_LABELS).map(([type, label]) => [label, shown.filter((person) => (person.staffType || 'teaching') === type)]).filter(([, list]) => list.length);
  const chosenAccount = chosen && accountFor(chosen);
  const counts = { here: everybody.filter((person) => !person.vacant).length, posts: openPosts.length + removedPosts.length, drafts: drafts.length, left: gone.length };

  return (
    <div className="stack">
      <section className="staff-room__top">
        <div>
          <p>Choose somebody to correct the details, to add the person who replaces them, or because they left. A position without a person waits under Positions. What you publish changes the website, the timetables and all hubs at once.</p>
        </div>
        <button type="button" className="staff-room__add" onClick={() => setDraft({ kind: 'new', key: 'new', person: BLANK })}>
          <Icon name="user-plus" size={34} />
          <span><strong>Add a new staff member</strong><small>A new position. Replaces nobody.</small></span>
        </button>
      </section>

      <div ref={top}><Alert tone={note?.tone} onDismiss={() => setNote(null)}>{note?.text}</Alert></div>

      {welcome && (
        <section className="staff-welcome" role="status">
          <Icon name="seal-check" size={48} />
          <div>
            <h3>{welcome.old ? `${welcome.name} now stands in the place of ${welcome.old}` : `${welcome.name} is on the website now`}</h3>
            {welcome.office ? (
              <p>Nothing else to do. This person needs no account.</p>
            ) : welcome.mailed ? (
              <p>The personal code was emailed to {welcome.email}. Tell {firstName(welcome.name)} the default password yourself.</p>
            ) : welcome.code ? (
              <p>The personal code is <strong className="staff-code">{showCode(welcome.code)}</strong>. Give it only to {firstName(welcome.name)}.</p>
            ) : (
              <p>Next, {firstName(welcome.name)} needs the personal code to make an own account.{welcome.old ? ' After the first sign-in the classes and marks follow by themselves.' : ''}</p>
            )}
            <div className="button-row">
              {!welcome.office && !welcome.mailed && !(welcome.code && !welcome.email) && (
                <button type="button" className="button button--small" disabled={busy} onClick={giveCode}>{welcome.email ? `Email the code to ${welcome.email}` : 'Make the personal code'}</button>
              )}
              {welcome.code && (
                <button type="button" className="button button--ghost button--small" onClick={() => navigator.clipboard.writeText(slipMessage(welcome.person, welcome.code)).then(() => setNote({ tone: 'success', text: `The message for ${welcome.name} is copied. Paste it in a chat with this person only.` })).catch(() => {})}>Copy as a message</button>
              )}
              <button type="button" className="button button--ghost button--small" onClick={() => setWelcome(null)}>Done</button>
            </div>
          </div>
        </section>
      )}

      <div className="staff-room__bar">
        <div className="segmented" role="tablist" aria-label="Which staff">
          {VIEWS.map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={view === id} className={view === id ? 'is-active' : ''} onClick={() => setView(id)}>{label} ({counts[id]})</button>
          ))}
        </div>
        {view === 'here' && (
          <label className="staff-room__search">
            <Icon name="magnifying-glass" size={20} />
            <span className="sr-only">Search</span>
            <input type="search" placeholder="Name, subject or class" value={search} onChange={(event) => setSearch(event.target.value)} />
          </label>
        )}
      </div>

      {view === 'here' && (groups.length === 0 ? <EmptyState title="Nobody found">Try another name, a subject or a class.</EmptyState> : groups.map(([label, list]) => (
        <section key={label}>
          <h3 className="staff-room__group">{label}</h3>
          <div className="staff-list">
            {list.map((person) => {
              if (person.vacant) {
                const change = openPosts.find((item) => item.id === person.postId);
                return (
                  <button key={person.id} type="button" className="is-open-post" disabled={!change} onClick={() => setPlace(change)}>
                    <Sign icon="hourglass-medium" size={52} tone="gold" />
                    <span>
                      <strong>Awaiting replacement</strong>
                      <small>{[(person.position || 'Teacher').split(' — ')[0], person.subjects?.slice(0, 2).join(', ')].filter(Boolean).join(', ')}{person.classes?.length ? ` · ${person.classes.join(', ')}` : ''}</small>
                      <span className="staff-list__tags"><em>{person.advertised ? 'Advertised' : 'Not advertised yet'}</em></span>
                    </span>
                    <Icon name="arrow-right" size={18} />
                  </button>
                );
              }
              const account = accountFor(person);
              return (
                <button key={person.id} type="button" onClick={() => setChosen(person)}>
                  <Avatar name={person.displayName} photoURL={person.photoURL} size={60} />
                  <span>
                    <strong>{person.displayName}</strong>
                    <small>{[(person.position || 'Teacher').split(' — ')[0], person.subjects?.slice(0, 2).join(', ')].filter(Boolean).join(', ')}{person.classes?.length ? ` · ${person.classes.join(', ')}` : ''}</small>
                    {(!person.photoURL || person.hidden || (!account && person.staffType !== 'office')) && (
                      <span className="staff-list__tags">
                        {!person.photoURL && <em>No photo</em>}
                        {person.hidden && <em>Not on the website</em>}
                        {!account && person.staffType !== 'office' && <em>No account yet</em>}
                      </span>
                    )}
                  </span>
                  <Icon name="arrow-right" size={18} />
                </button>
              );
            })}
          </div>
        </section>
      )))}

      {view === 'posts' && (openPosts.length + removedPosts.length === 0 ? <EmptyState title="Every position is filled">When somebody leaves, the position waits here until you add the replacement. Positions that the government removed are kept here too.</EmptyState> : (
        <>
          {[['Awaiting a replacement', openPosts], ['No longer there', removedPosts]].filter(([, list]) => list.length).map(([label, list]) => (
            <section key={label}>
              <h3 className="staff-room__group">{label}</h3>
              <div className="staff-list staff-list--wide">
                {list.map((change) => (
                  <div key={change.id} className={change.post === 'removed' ? 'is-removed-post' : 'is-open-post'}>
                    <Sign icon={change.post === 'removed' ? 'prohibit' : 'hourglass-medium'} size={52} tone={change.post === 'removed' ? 'slate' : 'gold'} />
                    <span>
                      <strong>{plainPosition(change.old)}</strong>
                      <small>{change.post === 'removed' ? `Removed by the government${change.removedOn ? ` from ${formatDate(change.removedOn)}` : ''}${change.removedRef ? ` · ${change.removedRef}` : ''}` : change.post ? advertOf(change) : 'Not decided yet'}</small>
                      <small>Was {change.old.name}{change.old.classNames?.length ? `, class teacher of ${change.old.classNames.join(', ')}` : ''}</small>
                    </span>
                    <span className="button-row">
                      {change.post !== 'removed' && <button type="button" className="button button--small" onClick={() => setDraft(fillPost(change))}>Add the replacement</button>}
                      <button type="button" className="button button--ghost button--small" onClick={() => setPlace(change)}>Change</button>
                    </span>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </>
      ))}

      {view === 'drafts' && (drafts.length === 0 ? <EmptyState title="No drafts">A replacement or a new member of staff that you save as a draft waits here until you publish it.</EmptyState> : (
        <div className="staff-list staff-list--wide">
          {drafts.map((change) => (
            <div key={change.id}>
              <Avatar name={change.person?.name || '?'} photoURL={change.person?.photo} size={60} />
              <span>
                <strong>{change.person?.name?.trim() || 'No name yet'}</strong>
                <small>{change.old ? `Replaces ${change.old.name}` : 'New position'} · saved {formatDate(change.at)}{change.byName ? ` by ${change.byName}` : ''}</small>
              </span>
              <span className="button-row">
                <button type="button" className="button button--small" onClick={() => setDraft(change)}>Continue</button>
                <ConfirmButton className="button button--ghost button--small" confirmText="Delete this draft?" onConfirm={() => run(() => staffChanges.discard(change.id))}>Delete</ConfirmButton>
              </span>
            </div>
          ))}
        </div>
      ))}

      {view === 'left' && (gone.length === 0 ? <EmptyState title="Nobody yet">Staff who left the school are kept here with the reason and the last day. Only the principal and the office see this list.</EmptyState> : (
        <div className="staff-list staff-list--wide">
          {gone.map((change) => (
            <div key={change.id}>
              <Avatar name={change.old.name} photoURL={change.old.photo} size={60} />
              <span>
                <strong>{change.old.name}</strong>
                <small>{[change.old.position, change.reason, change.lastDay && `last day ${formatDate(change.lastDay)}`].filter(Boolean).join(' · ')}</small>
                <small>{change.person ? `Replaced by ${change.person.name.trim()}${change.handedOverAt ? '. Classes and marks were handed over.' : change.handOver ? '. Classes and marks follow after the first sign-in.' : '.'}` : change.post === 'removed' ? 'The position was removed.' : 'The position waits for a replacement.'}{change.note ? ` ${change.note}` : ''}</small>
              </span>
              <span className="button-row">
                {!change.person && <button type="button" className="button button--small" onClick={() => (change.post === 'removed' ? setPlace(change) : setDraft(fillPost(change)))}>{change.post === 'removed' ? 'The position' : 'Add the replacement'}</button>}
                <ConfirmButton className="button button--ghost button--small" confirmText={change.person ? `Show ${change.old.name} on the website again? ${change.person.name.trim()} stays too.` : `Is ${change.old.name} a member of staff again?`} disabled={busy} onConfirm={() => run(() => staffChanges.bringBack(change, data, actor)).then((ok) => ok && setNote({ tone: 'success', text: `${change.old.name} is a member of staff again.` }))}>Bring back</ConfirmButton>
              </span>
            </div>
          ))}
        </div>
      ))}

      {place && (
        <PostDialog
          change={place}
          busy={busy}
          onClose={() => setPlace(null)}
          onFill={() => { setDraft(fillPost(place)); setPlace(null); }}
          onSave={async (form) => {
            if (!(await run(() => staffChanges.setPost(place, form, actor)))) { setPlace(null); return; }
            setPlace(null);
            setView('posts');
            setNote({ tone: 'success', text: form.post === 'removed' ? 'The position is marked as removed. The website does not show it any more.' : 'Saved. The website shows that this position awaits a replacement.' });
          }}
        />
      )}

      {chosen && (
        <PersonChoices
          person={chosen}
          account={chosenAccount}
          data={data}
          busy={busy}
          locked={chosenAccount?.uid === actor.uid ? 'This is your own card. When you hand over the school, first make an account with the role Principal for the new principal under “Accounts”. The new principal then adds the change here.' : chosenAccount && rolesOf(chosenAccount).some((role) => [ROLES.PRINCIPAL, ROLES.ADMIN].includes(role)) && !(actor.roles || [actor.role]).includes(ROLES.PRINCIPAL) ? 'Only the principal can replace a principal or an administrator.' : ''}
          onClose={() => setChosen(null)}
          onEdit={() => { setDraft(editDraft(chosen)); setChosen(null); }}
          onReplace={(old) => { setDraft(replaceDraft(old)); setChosen(null); }}
          onLeave={publish}
        />
      )}
    </div>
  );
}
