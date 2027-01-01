import React, { useEffect, useRef, useState } from 'react';
import { Alert, ConfirmButton, EmptyState, Field, Modal, ProgressBar, Spinner } from '../../../components/ui.jsx';
import { friendlyAuthError } from '../../../services/authService.js';
import { SUBJECTS } from '../../../services/lmsService.js';
import { DEPARTMENTS, ROLES } from '../../../services/roles.js';
import { accountOf, showCode, staffAccounts } from '../../../services/staffAccounts.js';
import { staffMail } from '../../../services/staffMail.js';
import { printSlips, slipMessage } from '../../../utils/staffSlips.js';
import { START_NAME, usesInventedAddress } from '../../../services/usernames.js';
import { asset } from '../../../utils/asset.js';
import { timeAgo } from '../../../utils/exportHelper.js';

const GUIDE = 'guides/teachers-first-sign-in.pdf';

const NOBODY = { name: '', role: ROLES.TEACHER, subjects: [], department: '', headOf: [], classTeacher: '', schoolEmail: '' };

function StartLogin({ start, actor, run, busy }) {
  const [password, setPassword] = useState('');
  const [change, setChange] = useState(false);
  const save = (event) => {
    event.preventDefault();
    run(async () => {
      await staffAccounts.createStartLogin(password, start, actor);
      setPassword('');
      setChange(false);
    }, `Teachers can sign in with the username ${START_NAME} and this password now.`);
  };
  return (
    <section className="card stack">
      <div className="section-head">
        <h2>Shared first sign-in</h2>
        {start && <span className={`tag ${start.on ? 'tag--ok' : 'tag--warn'}`}>{start.on ? 'On' : 'Off'}</span>}
      </div>
      <p>
        Every teacher signs in once with the username <strong>{START_NAME}</strong> and the default password, and then types the personal code from their email. The code opens only that teacher’s own card, so nobody can choose or change somebody else. Nothing of the school can be seen with the shared sign-in itself.
      </p>
      {(!start || change) && (
        <form className="toolbar" onSubmit={save}>
          <label className="inline-field inline-field--grow">
            <span>Default password</span>
            <input autoComplete="off" autoCapitalize="none" spellCheck={false} required minLength={8} placeholder="At least 8 characters with letters and numbers" value={password} onChange={(event) => setPassword(event.target.value)} />
          </label>
          <button type="submit" className="button" disabled={busy}>
            {start ? 'Use this password' : 'Switch on'}
          </button>
        </form>
      )}
      {start && (
        <div className="button-row">
          <button type="button" className="button button--ghost button--small" disabled={busy} onClick={() => run(() => staffAccounts.switchStartLogin(start, !start.on, actor), start.on ? 'The shared sign-in is off. Teachers who have their own account are not affected.' : 'The shared sign-in is on.')}>
            {start.on ? 'Switch off' : 'Switch on again'}
          </button>
          {!change && (
            <button type="button" className="button button--ghost button--small" onClick={() => setChange(true)}>
              Change the default password
            </button>
          )}
        </div>
      )}
    </section>
  );
}

function PersonForm({ person, onSave, onClose, busy, children }) {
  const [form, setForm] = useState({ ...NOBODY, ...person });
  const set = (field) => (event) => setForm({ ...form, [field]: event.target.value });
  const toggle = (field, item) => (event) => setForm({ ...form, [field]: event.target.checked ? [...form[field], item] : form[field].filter((other) => other !== item) });
  return (
    <Modal open wide title={person.id ? person.name : 'Add a person'} onClose={onClose}>
      <form
        className="form-grid form-grid--two"
        onSubmit={(event) => {
          event.preventDefault();
          onSave({ ...form, name: form.name.trim(), schoolEmail: form.schoolEmail.trim().toLowerCase() });
        }}
      >
        <Field label="Name">
          <input required value={form.name} onChange={set('name')} />
        </Field>
        <Field label="Works as">
          <select value={form.role} onChange={set('role')}>
            <option value={ROLES.TEACHER}>Teacher</option>
            <option value={ROLES.HOSTEL}>Hostel staff</option>
          </select>
        </Field>
        <Field label="School email" hint="The personal code is sent here. Only okatanass.com addresses.">
          <input type="email" pattern="[a-z0-9][a-z0-9._\-]*@okatanass\.com" title="An address that ends with @okatanass.com" value={form.schoolEmail} onChange={set('schoolEmail')} />
        </Field>
        {form.role === ROLES.TEACHER && (
          <>
            <Field label="Department">
              <select value={form.department} onChange={set('department')}>
                <option value="">Not chosen yet</option>
                {DEPARTMENTS.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </Field>
            <Field label="Class teacher of" hint="For example 8A. Used only when that class has no class teacher yet.">
              <input value={form.classTeacher} onChange={set('classTeacher')} />
            </Field>
            <fieldset className="span-all checkbox-grid">
              <legend>Head of department</legend>
              {DEPARTMENTS.map((name) => (
                <label key={name} className="checkbox">
                  <input type="checkbox" checked={form.headOf.includes(name)} onChange={toggle('headOf', name)} />
                  {name}
                </label>
              ))}
            </fieldset>
            <fieldset className="span-all checkbox-grid">
              <legend>Subjects</legend>
              {SUBJECTS.map((subject) => (
                <label key={subject} className="checkbox">
                  <input type="checkbox" checked={form.subjects.includes(subject)} onChange={toggle('subjects', subject)} />
                  {subject}
                </label>
              ))}
            </fieldset>
          </>
        )}
        <div className="span-all">
          <button type="submit" className="button" disabled={busy}>
            Save
          </button>
        </div>
      </form>
      {children}
    </Modal>
  );
}

/** First accounts for the teachers: the shared sign-in, who has to be confirmed, and the list. */
export default function StaffAccounts({ users, classes, claims, actor, onManage }) {
  const [roster, setRoster] = useState(null);
  const [codes, setCodes] = useState([]);
  const [start, setStart] = useState(undefined);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(null);
  const [note, setNote] = useState(null);
  const top = useRef(null);
  // The buttons are far down in a long list; the answer must be seen.
  useEffect(() => { if (note) top.current?.scrollIntoView({ block: 'center' }); }, [note]);
  useEffect(() => staffAccounts.subscribeRoster(setRoster, (error) => { setRoster([]); setNote({ tone: 'error', text: friendlyAuthError(error) }); }), []);
  useEffect(() => staffAccounts.subscribeCodes(setCodes, () => setCodes([])), []);
  useEffect(() => staffAccounts.subscribeStartLogin(setStart), []);

  // Somebody of the list who already has an account must not be able to make a second one.
  useEffect(() => {
    (roster || []).filter((item) => !item.uid && accountOf(item, users)).forEach((item) => staffAccounts.savePerson({ ...item, uid: accountOf(item, users).uid }).catch(console.warn));
  }, [roster, users]);

  const run = async (work, done) => {
    setBusy(true);
    setNote(null);
    try {
      const said = await work();
      setNote({ tone: 'success', text: typeof said === 'string' ? said : done });
      return true;
    } catch (error) {
      setNote({ tone: 'error', text: friendlyAuthError(error) });
      return false;
    } finally {
      setBusy(false);
    }
  };
  if (!roster || start === undefined) return <Spinner label="Loading the list of teachers" />;

  const person = (id) => roster.find((item) => item.id === id);
  // Accounts of before the personal codes still have to be confirmed.
  const waiting = claims.filter((claim) => !claim.code && person(claim.id));
  const codeOf = (item) => codes.find((code) => code.personId === item.id)?.id || '';
  const mailedAt = (item) => codes.find((code) => code.personId === item.id)?.mailedAt || 0;
  const without = roster.filter((item) => !accountOf(item, users) && !claims.some((claim) => claim.id === item.id));
  /** The codes of these people; whoever has none yet gets one. */
  const withCodes = async (people) => {
    const missing = people.filter((item) => !codeOf(item));
    const made = missing.length ? await staffAccounts.makeCodes(missing) : {};
    return people.map((item) => ({ person: item, code: codeOf(item) || made[item.id] }));
  };
  const notMailed = without.filter((item) => item.schoolEmail && !mailedAt(item));
  /** Emails these codes, and says exactly who did not get one. list: [{ person, code }] */
  const mail = async (list) => {
    setProgress(0);
    try {
      const { sent, failed } = await staffMail.send(list.map((item) => item.code), (count) => setProgress(Math.round((count / list.length) * 100)));
      if (failed.length) {
        const problems = failed.map((item) => `${list.find((other) => other.code === item.code)?.person.name || item.code}: ${item.reason}`);
        throw new Error(`${sent.length ? `${sent.length} sent. ` : ''}Not sent to ${failed.length}: ${[...new Set(problems)].join(' ')}`);
      }
      return list.length === 1 ? `The code of ${list[0].person.name} was emailed to ${list[0].person.schoolEmail}.` : `${sent.length} teachers were emailed their own code.`;
    } finally {
      setProgress(null);
    }
  };
  /** A new code, straight to the teacher. The old one stops working. */
  const newCode = async (item) => {
    const made = await staffAccounts.makeCodes([item], codeOf(item));
    if (!item.schoolEmail) return `${item.name} has a new code: ${showCode(made[item.id])}. There is no school email for this person, so give it to them yourself.`;
    try {
      return `New code. ${await mail([{ person: item, code: made[item.id] }])}`;
    } catch (error) {
      throw new Error(`The new code is made, but it was not emailed. ${error.message}`);
    }
  };
  const open = (item) => item.department === '' && item.role !== ROLES.HOSTEL;
  const load = () => run(async () => {
    const added = await staffAccounts.loadRoster(roster, users);
    return added ? `${added} teachers were added.` : 'Everybody from okatanass.com is in the list already.';
  });

  return (
    <div className="stack">
      <div ref={top}>
        <Alert tone={note?.tone} onDismiss={() => setNote(null)}>
          {note?.text}
        </Alert>
      </div>

      {waiting.length > 0 && (
        <section className="card stack">
          <div className="section-head">
            <h2>Confirm these teachers</h2>
            {waiting.length > 1 && (
              <ConfirmButton
                className="button button--small"
                confirmText={`Did all ${waiting.length} tell you that it was them?`}
                disabled={busy}
                onConfirm={() => run(async () => { for (const claim of waiting) await staffAccounts.confirm(claim, person(claim.id), classes, actor); }, `${waiting.length} teachers can work now.`)}
              >
                Confirm all
              </ConfirmButton>
            )}
          </div>
          <p className="muted">They made their own username. Check with the teacher that it was really them, because others may know the default password too. After that the Teacher Hub opens for them.</p>
          <ul className="queue">
            {waiting.map((claim) => (
              <li key={claim.id}>
                <div>
                  <strong>{claim.name}</strong>
                  <small>
                    Username {claim.username} · {timeAgo(claim.at)}
                    {claim.recovery ? '' : ' · no Google email yet'}
                  </small>
                </div>
                <button type="button" className="button button--small" disabled={busy} onClick={() => run(() => staffAccounts.confirm(claim, person(claim.id), classes, actor), `${claim.name} can work now.`)}>
                  Confirm
                </button>
                <ConfirmButton className="button button--ghost button--small" confirmText="Close this account and free the name?" disabled={busy} onConfirm={() => run(() => staffAccounts.startAgain({ rosterId: claim.id, uid: claim.uid, name: claim.name }, actor), `${claim.name} is free in the list again.`)}>
                  Not this person
                </ConfirmButton>
              </li>
            ))}
          </ul>
        </section>
      )}

      <StartLogin start={start} actor={actor} run={run} busy={busy} />

      {without.length > 0 && (
        <section className="card stack">
          <div className="section-head">
            <h2>Personal codes</h2>
            {notMailed.length > 0 && (
              <ConfirmButton className="button button--small" confirmText={`Email ${notMailed.length} teachers their own code now?`} disabled={busy} onConfirm={() => run(async () => mail(await withCodes(notMailed)))}>
                Email the codes to {notMailed.length} teachers
              </ConfirmButton>
            )}
          </div>
          <p>
            Every teacher gets an email at their own okatanass.com address, with only their own code and the guide with pictures. The default password is not in the email: tell it to the teachers yourself, for example in a meeting.
          </p>
          <ProgressBar value={progress} />
          <p className="muted small">
            <a href={asset(GUIDE)} target="_blank" rel="noreferrer">
              Open the guide for teachers
            </a>{' '}
            ·{' '}
            <button type="button" className="link-button" disabled={busy} onClick={() => run(async () => { printSlips(await withCodes(without)); }, `The slips of ${without.length} people are ready to print.`)}>
              Print the codes on paper instead
            </button>
          </p>
        </section>
      )}

      <section className="card stack">
        <div className="section-head">
          <h2>Teachers</h2>
          <div className="button-row">
            <button type="button" className="button button--ghost button--small" disabled={busy} onClick={() => setEditing(NOBODY)}>
              Add a person
            </button>
            <button type="button" className={`button button--small ${roster.length ? 'button--ghost' : ''}`} disabled={busy} onClick={load}>
              {roster.length ? 'Add missing teachers from okatanass.com' : 'Load the teachers of okatanass.com'}
            </button>
          </div>
        </div>
        {roster.length === 0 ? (
          <EmptyState title="The list is empty">Load the teachers of okatanass.com with their subjects, departments and classes. You can correct everything before they sign in.</EmptyState>
        ) : (
          <>
            {roster.some(open) && <Alert tone="info">{roster.filter(open).length} teachers have no department yet, because okatanass.com does not say where their subjects belong. Press Edit to choose one.</Alert>}
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Department</th>
                    <th>Subjects</th>
                    <th>Class</th>
                    <th>Account</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {roster.map((item) => {
                    const account = accountOf(item, users);
                    const claim = claims.find((other) => other.id === item.id);
                    return (
                      <tr key={item.id}>
                        <td>
                          {item.name}
                          {item.headOf.length > 0 && <small className="block muted">Head of department</small>}
                        </td>
                        <td>{(account?.headOf?.[0] || account?.department || item.department) || <span className="muted">Not chosen</span>}</td>
                        <td>{(account?.subjects?.length ? account.subjects : item.subjects).join(', ')}</td>
                        <td>{item.classTeacher}</td>
                        <td>
                          {account ? (
                            <>
                              <span className="tag tag--ok">Has an account</span>
                              <small className="block muted">{account.username || account.email}{claim?.at ? ` · made ${timeAgo(claim.at)}` : ''}{usesInventedAddress(account.email) ? ' · no Google email' : ''}</small>
                            </>
                          ) : claim ? (
                            <span className="tag tag--ochre">{claim.code ? 'Being made' : 'Confirm above'}</span>
                          ) : (
                            <>
                              <span className="muted">Not yet</span>
                              {codeOf(item) && <small className="block staff-code">{showCode(codeOf(item))}</small>}
                              {mailedAt(item) > 0 && <small className="block muted">Emailed {timeAgo(mailedAt(item))}</small>}
                            </>
                          )}
                        </td>
                        <td className="staff-actions">
                          {account ? (
                            <>
                              <button type="button" className="button button--ghost button--small" onClick={() => onManage(account.uid)}>
                                Open
                              </button>{' '}
                              {account.rosterId === item.id && (
                                <ConfirmButton className="button button--ghost button--small" confirmText="Close this account and email a new code? Its classes and marks stay with the old account." disabled={busy} onConfirm={() => run(async () => { await staffAccounts.startAgain({ rosterId: item.id, uid: account.uid, name: item.name, code: codeOf(item) }, actor); return `The account is closed. ${await newCode(item)}`; })}>
                                  Start again
                                </ConfirmButton>
                              )}
                            </>
                          ) : (
                            <>
                              {!claim && item.schoolEmail && !mailedAt(item) && (
                                <button type="button" className="button button--small" disabled={busy} onClick={() => run(async () => mail(await withCodes([item])))}>
                                  Email code
                                </button>
                              )}{' '}
                              {!claim && (mailedAt(item) || !item.schoolEmail) && (
                                <ConfirmButton className="button button--ghost button--small" confirmText={`${item.schoolEmail ? 'Email a new code' : 'Make a new code'}? The old one stops working.`} disabled={busy} onConfirm={() => run(() => newCode(item))}>
                                  {item.schoolEmail ? 'Email new code' : 'New code'}
                                </ConfirmButton>
                              )}{' '}
                              <button type="button" className="button button--ghost button--small" onClick={() => setEditing(item)}>
                                Edit
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
      {editing && (
        <PersonForm person={editing} busy={busy} onClose={() => setEditing(null)} onSave={(item) => run(() => staffAccounts.savePerson(item, item.id ? codeOf(item) : ''), `${item.name} was saved.`).then((ok) => ok && setEditing(null))}>
          {editing.id && !claims.some((claim) => claim.id === editing.id) && (
            <div className="account-editor__danger">
              <ConfirmButton className="button button--ghost button--small" confirmText={`Make ${editing.schoolEmail ? 'and email ' : ''}a new code? The old one stops working.`} disabled={busy} onConfirm={() => run(() => newCode(editing)).then((ok) => ok && setEditing(null))}>
                {editing.schoolEmail ? 'Email new code' : 'New code'}
              </ConfirmButton>
              <button
                type="button"
                className="button button--ghost button--small"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    const [{ code }] = await withCodes([editing]);
                    await navigator.clipboard.writeText(slipMessage(editing, code));
                  }, `The message for ${editing.name} is copied. Paste it in a chat with this teacher only.`).then((ok) => ok && setEditing(null))
                }
              >
                Copy as a message
              </button>
              <ConfirmButton className="button button--ghost button--small" confirmText="Remove from the list and from the staff page?" disabled={busy} onConfirm={() => run(() => staffAccounts.removePerson(editing.id, codeOf(editing)), `${editing.name} was removed.`).then((ok) => ok && setEditing(null))}>
                Remove from the list
              </ConfirmButton>
            </div>
          )}
        </PersonForm>
      )}
    </div>
  );
}
