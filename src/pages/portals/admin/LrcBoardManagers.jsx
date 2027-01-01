import React, { useMemo, useState } from 'react';
import { Alert, ConfirmButton, Field, Avatar } from '../../../components/ui.jsx';
import { friendlyAuthError } from '../../../services/authService.js';
import { lms } from '../../../services/lmsService.js';
import { GENDERS, BOARD_POSITIONS, portfolioLabel, genderLabel } from '../../../services/roles.js';

// ===========================================================================
// LRC: portfolio slots and members
// ===========================================================================

export function LrcManager({ learners, portfolios, actor, onOpenAccount }) {
  const [form, setForm] = useState({ title: '', scope: 'both', executive: false, sortOrder: 100, description: '' });
  const [search, setSearch] = useState('');
  const [problem, setProblem] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const members = learners.filter((learner) => learner.lrcMember);
  const learnerById = useMemo(() => new Map(learners.map((learner) => [learner.id, learner])), [learners]);
  const candidates = search.trim()
    ? learners
        .filter((learner) => !learner.lrcMember && `${learner.fullName} ${learner.className} ${learner.admissionNo || ''}`.toLowerCase().includes(search.trim().toLowerCase()))
        .slice(0, 12)
    : [];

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

  const createPortfolio = (event) => {
    event.preventDefault();
    run(
      () =>
        lms.saveLrcPortfolio(
          {
            title: form.title,
            gender: form.scope === 'both' ? 'any' : form.scope,
            bothGenders: form.scope === 'both',
            executive: form.executive,
            sortOrder: form.sortOrder,
            description: form.description
          },
          actor
        ),
      form.scope === 'both' ? `“${form.title}” created for girls and for boys.` : `“${form.title}” created.`
    ).then(() => setForm({ ...form, title: '', description: '' }));
  };

  return (
    <div className="stack">
      <Alert tone="success" onDismiss={() => setMessage('')}>
        {message}
      </Alert>
      <Alert tone="error" onDismiss={() => setProblem('')}>
        {problem}
      </Alert>
      <div className="split">
        <form className="card form-grid" onSubmit={createPortfolio}>
          <h2>Create a portfolio</h2>
          <p className="muted small">
            Portfolios such as “Head of LRC” or “Sports Officer” can be created once for girls and once for boys, so each is held by a learner of that
            gender. Use “Open to any learner” for a portfolio with a single holder.
          </p>
          <Field label="Portfolio title" hint="e.g. Head of LRC, Deputy Head, Secretary, Sports Officer, Hostel Representative">
            <input required maxLength={80} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} />
          </Field>
          <Field label="Who can hold it">
            <select value={form.scope} onChange={(event) => setForm({ ...form, scope: event.target.value })}>
              <option value="both">Two slots: one for a girl and one for a boy</option>
              <option value="female">Girls only (one slot)</option>
              <option value="male">Boys only (one slot)</option>
              <option value="any">Open to any learner (one slot)</option>
            </select>
          </Field>
          <Field label="Order on the website" hint="Lower numbers appear first.">
            <input type="number" min="0" value={form.sortOrder} onChange={(event) => setForm({ ...form, sortOrder: event.target.value })} />
          </Field>
          <Field label="Duties (optional)">
            <textarea rows={2} maxLength={300} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />
          </Field>
          <label className="checkbox">
            <input type="checkbox" checked={form.executive} onChange={(event) => setForm({ ...form, executive: event.target.checked })} />
            Part of the LRC executive
          </label>
          <button type="submit" className="button" disabled={busy}>
            Create portfolio
          </button>
        </form>

        <section className="card">
          <h2>Select learners for the LRC</h2>
          <p className="muted small">
            Find a learner and add them to the LRC. Then press their name to open their account and give them one or more portfolios.
          </p>
          <input type="search" placeholder="Search by name, class or admission number" value={search} onChange={(event) => setSearch(event.target.value)} />
          {candidates.length > 0 && (
            <ul className="media-list">
              {candidates.map((learner) => (
                <li key={learner.id}>
                  <div>
                    <strong>{learner.fullName}</strong>
                    <small>
                      {learner.className} · {genderLabel(learner.gender)}
                    </small>
                  </div>
                  <button
                    type="button"
                    className="button button--small"
                    disabled={busy}
                    onClick={() => run(() => lms.setLrcMembership(learner, true, portfolios, actor), `${learner.fullName} added to the LRC.`).then(() => setSearch(''))}
                  >
                    Add to LRC
                  </button>
                </li>
              ))}
            </ul>
          )}
          <h3>Current LRC ({members.length})</h3>
          {members.length === 0 ? (
            <p className="muted">No learners selected yet.</p>
          ) : (
            <ul className="media-list">
              {members.map((learner) => {
                const held = portfolios.filter((portfolio) => portfolio.holderUid === learner.id);
                return (
                  <li key={learner.id}>
                    <div>
                      <button type="button" className="link-button" onClick={() => onOpenAccount(learner.id)}>
                        {learner.fullName}
                      </button>
                      <small>
                        {learner.className} · {genderLabel(learner.gender)} · {held.length ? held.map(portfolioLabel).join(', ') : 'no portfolio yet'}
                      </small>
                    </div>
                    <button type="button" className="button button--ghost button--small" onClick={() => onOpenAccount(learner.id)}>
                      Portfolios
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <section className="card">
        <h2>Portfolio slots</h2>
        {portfolios.length === 0 ? (
          <p className="muted">No portfolios yet. Create them above.</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Portfolio</th>
                  <th>For</th>
                  <th>Held by</th>
                  <th>Order</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {portfolios.map((portfolio) => {
                  const holder = portfolio.holderUid ? learnerById.get(portfolio.holderUid) : null;
                  return (
                    <tr key={portfolio.id}>
                      <td>
                        <strong>{portfolio.title}</strong>
                        {portfolio.executive && <span className="tag tag--ochre">Executive</span>}
                        {portfolio.description && <small className="block muted">{portfolio.description}</small>}
                      </td>
                      <td>{portfolio.gender === 'female' ? 'Girls' : portfolio.gender === 'male' ? 'Boys' : 'Any learner'}</td>
                      <td>
                        {holder ? (
                          <button type="button" className="link-button" onClick={() => onOpenAccount(holder.id)}>
                            {holder.fullName} ({holder.className})
                          </button>
                        ) : (
                          <span className="muted">Vacant</span>
                        )}
                      </td>
                      <td>{portfolio.sortOrder}</td>
                      <td>
                        <ConfirmButton
                          className="button button--ghost button--small"
                          confirmText={holder ? 'Delete and free holder?' : 'Delete?'}
                          onConfirm={() => run(() => lms.deleteLrcPortfolio(portfolio, portfolios, actor), 'Portfolio deleted.')}
                        >
                          Delete
                        </ConfirmButton>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

// ===========================================================================
// School board
// ===========================================================================

const BLANK_MEMBER = {
  name: '',
  title: '',
  position: 'Parent Representative',
  termStart: '',
  termEnd: '',
  bio: '',
  email: '',
  showEmail: false,
  photoURL: '',
  active: true,
  sortOrder: 100
};

export function BoardManager({ board, actor }) {
  const [form, setForm] = useState(BLANK_MEMBER);
  const [problem, setProblem] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async (event) => {
    event.preventDefault();
    setBusy(true);
    setProblem('');
    setMessage('');
    try {
      await lms.saveBoardMember(form, actor);
      setMessage(`${form.name} saved. The School Board page shows it now.`);
      setForm(BLANK_MEMBER);
    } catch (error) {
      setProblem(friendlyAuthError(error));
    } finally {
      setBusy(false);
    }
  };

  const choosePhoto = async (event) => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    try {
      const photo = await lms.uploadPublicMedia('lrc', file);
      setForm((current) => ({ ...current, photoURL: photo.url }));
    } catch (error) {
      setProblem(error.message);
    }
  };

  const defaultOrder = (position) => {
    const index = BOARD_POSITIONS.indexOf(position);
    return index === -1 ? 100 : (index + 1) * 10;
  };

  return (
    <div className="split">
      <form className="card form-grid" onSubmit={save}>
        <h2>{form.id ? `Edit ${form.name}` : 'Add a board member'}</h2>
        <Alert tone="success" onDismiss={() => setMessage('')}>
          {message}
        </Alert>
        <Alert tone="error" onDismiss={() => setProblem('')}>
          {problem}
        </Alert>
        <div className="profile-header">
          <Avatar name={form.name} photoURL={form.photoURL} size={72} />
          <label className="button button--ghost button--small file-button">
            {form.photoURL ? 'Change photo' : 'Add photo'}
            <input type="file" accept="image/*" onChange={choosePhoto} />
          </label>
        </div>
        <Field label="Full name">
          <input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
        </Field>
        <Field label="Title (optional)" hint="e.g. Mr, Ms, Dr, Pastor">
          <input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} />
        </Field>
        <Field label="Position on the board">
          <select value={form.position} onChange={(event) => setForm({ ...form, position: event.target.value, sortOrder: form.id ? form.sortOrder : defaultOrder(event.target.value) })}>
            {BOARD_POSITIONS.map((position) => (
              <option key={position}>{position}</option>
            ))}
          </select>
        </Field>
        <div className="form-grid form-grid--two">
          <Field label="Term starts" hint="Year, e.g. 2024">
            <input value={form.termStart} maxLength={10} onChange={(event) => setForm({ ...form, termStart: event.target.value })} />
          </Field>
          <Field label="Term ends">
            <input value={form.termEnd} maxLength={10} onChange={(event) => setForm({ ...form, termEnd: event.target.value })} />
          </Field>
        </div>
        <Field label="Short introduction (optional)">
          <textarea rows={3} maxLength={500} value={form.bio} onChange={(event) => setForm({ ...form, bio: event.target.value })} />
        </Field>
        <Field label="Email (optional)">
          <input type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
        </Field>
        <label className="checkbox">
          <input type="checkbox" checked={form.showEmail} onChange={(event) => setForm({ ...form, showEmail: event.target.checked })} />
          Show the email address on the website
        </label>
        <Field label="Order on the website" hint="Lower numbers appear first.">
          <input type="number" value={form.sortOrder} onChange={(event) => setForm({ ...form, sortOrder: event.target.value })} />
        </Field>
        <label className="checkbox">
          <input type="checkbox" checked={form.active !== false} onChange={(event) => setForm({ ...form, active: event.target.checked })} />
          Currently serving (untick to hide from the website)
        </label>
        <div className="button-row">
          <button type="submit" className="button" disabled={busy}>
            Save member
          </button>
          {form.id && (
            <button type="button" className="button button--ghost" onClick={() => setForm(BLANK_MEMBER)}>
              Cancel
            </button>
          )}
        </div>
      </form>

      <section className="card">
        <h2>School board ({board.filter((member) => member.active !== false).length} serving)</h2>
        {board.length === 0 ? (
          <p className="muted">No board members yet.</p>
        ) : (
          <ul className="media-list">
            {board.map((member) => (
              <li key={member.id}>
                <Avatar name={member.name} photoURL={member.photoURL} size={44} />
                <div>
                  <strong>
                    {member.title ? `${member.title} ` : ''}
                    {member.name}
                  </strong>
                  <small>
                    {member.position}
                    {member.termStart || member.termEnd ? ` · ${member.termStart}–${member.termEnd}` : ''}
                    {member.active === false ? ' · not shown' : ''}
                  </small>
                </div>
                <button type="button" className="button button--ghost button--small" onClick={() => setForm({ ...BLANK_MEMBER, ...member })}>
                  Edit
                </button>
                <ConfirmButton className="button button--ghost button--small" onConfirm={() => lms.deleteBoardMember(member, actor)}>
                  Remove
                </ConfirmButton>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export { GENDERS };
