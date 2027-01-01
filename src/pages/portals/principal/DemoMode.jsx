import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, ConfirmButton, EmptyState, ProgressBar, Spinner } from '../../../components/ui.jsx';
import { PEOPLE } from '../../../data/people.js';
import { friendlyAuthError } from '../../../services/authService.js';
import { demo } from '../../../services/demo.js';
import { printDemoCards } from '../../../utils/demoCards.js';
import { timeAgo } from '../../../utils/exportHelper.js';

/** Demo mode: the switch, the practice users with their passwords, and what each of them can try. */
export default function DemoMode({ actor }) {
  const [state, setState] = useState(null);
  const [accounts, setAccounts] = useState(undefined);
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(null);
  const [note, setNote] = useState(null);
  useEffect(() => demo.subscribe(setState), []);
  useEffect(() => demo.subscribeAccounts(setAccounts), []);
  const groups = useMemo(() => PEOPLE.map((person) => ({ ...person, users: (accounts?.list || []).filter((user) => user.role === person.id) })).filter((group) => group.users.length), [accounts]);
  if (!state || accounts === undefined) return <Spinner label="Loading the demo mode" />;

  const run = async (work, done) => {
    setBusy(true);
    setNote(null);
    try {
      setNote({ tone: 'success', text: (await work()) || done });
    } catch (error) {
      setNote({ tone: 'error', text: friendlyAuthError(error) });
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };
  const flip = () => run(() => demo.switch(!state.on, actor), state.on ? 'The demo mode is off. Everybody who was in the demo has been sent out.' : 'The demo mode is on. The sign-in page now offers "Open the demo".');
  const copy = (user) => run(() => navigator.clipboard.writeText(`Okatana demo\nhttps://okatanasecondaryschool.web.app/portal\nPress "Open the demo".\nUsername: ${user.username}\nPassword: ${user.password}${user.role === 'starter' ? `\nPersonal code: ${accounts.code}` : ''}`), `The sign-in of ${user.name} is copied.`);

  return (
    <div className="stack">
      <Alert tone={note?.tone} onDismiss={() => setNote(null)}>
        {note?.text}
      </Alert>
      <section className={`card demo-switch ${state.on ? 'is-on' : ''}`}>
        <div>
          <h2>Demo mode is {state.on ? 'on' : 'off'}</h2>
          <p>
            {state.on
              ? 'Everybody with a demo username can try the portal with invented people and marks. Real learners, teachers and marks are not touched.'
              : 'Switch it on to try the whole portal with practice users before the teachers start. When it is off, nobody can sign in with them.'}
          </p>
          {state.changedAt && (
            <p className="muted small">
              Changed {timeAgo(state.changedAt)}
              {state.changedByName ? ` by ${state.changedByName}` : ''}
            </p>
          )}
        </div>
        <button type="button" role="switch" aria-checked={state.on} aria-label="Demo mode" className="switch" disabled={busy || !accounts} onClick={flip}>
          <span />
        </button>
      </section>
      {!accounts ? (
        <EmptyState title="The demo users are not ready yet">They are made once, when the demo is installed.</EmptyState>
      ) : (
        <>
          <section className="card stack">
            <div className="section-head">
              <h2>Practice users</h2>
              <div className="button-row">
                <button type="button" className="button button--small" onClick={() => printDemoCards(accounts)}>
                  Print the cards
                </button>
                <button type="button" className="button button--ghost button--small" aria-pressed={show} onClick={() => setShow(!show)}>
                  {show ? 'Hide the passwords' : 'Show the passwords'}
                </button>
              </div>
            </div>
            <p>
              Give each tester one card. It has the username, the password and what to try. The <Link to="/guide">guide</Link> shows every step with pictures and videos.
            </p>
            {groups.map((group) => (
              <details key={group.id} className="demo-role" open={group.users.length < 4} style={{ '--role': group.color }}>
                <summary>
                  <strong>
                    {group.name} <span>{group.users.length}</span>
                  </strong>
                  <small>{group.does}</small>
                </summary>
                <div className="table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Name</th>
                        <th>Username</th>
                        <th>Password</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {group.users.map((user) => (
                        <tr key={user.username}>
                          <td>
                            {user.name}
                            <small className="block muted">{user.detail}</small>
                          </td>
                          <td>
                            <code>{user.username}</code>
                          </td>
                          <td>
                            <code>{show ? user.password : '••••••••'}</code>
                            {group.id === 'starter' && <small className="block muted">Personal code: {show ? accounts.code : '••••-••••'}</small>}
                          </td>
                          <td className="staff-actions">
                            <button type="button" className="button button--ghost button--small" onClick={() => copy(user)}>
                              Copy
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="demo-role__try">What to try</p>
                <ul>
                  {group.tries.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </details>
            ))}
          </section>
          <section className="card stack">
            <h2>Start the demo school again</h2>
            <p>Puts back the first practice data: all marks, messages and notices of the testers are removed. The usernames and passwords stay the same.</p>
            <ProgressBar value={progress} />
            <div>
              <ConfirmButton
                className="button button--ghost"
                confirmText="Remove everything the testers did?"
                disabled={busy}
                onConfirm={() => run(async () => { setProgress(1); const result = await demo.reset(accounts, setProgress); return `The demo school is as new: ${result.written} records put back, ${result.removed} of the testers removed.`; })}
              >
                Put back the first data
              </ConfirmButton>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
