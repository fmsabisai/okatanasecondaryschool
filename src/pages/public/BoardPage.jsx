import React, { useEffect, useMemo, useState } from 'react';
import { lms } from '../../services/lmsService.js';
import { Avatar, EmptyState, Spinner } from '../../components/ui.jsx';

const LEADERSHIP = ['Chairperson', 'Vice-Chairperson', 'Secretary', 'Treasurer'];

function term(member) {
  if (!member.termStart && !member.termEnd) return '';
  return `Term ${member.termStart || '…'}–${member.termEnd || '…'}`;
}

function BoardCard({ member, feature = false }) {
  return (
    <article className={`person-card board-card ${feature ? 'board-card--feature' : ''}`}>
      <Avatar name={member.name} photoURL={member.photoURL} size={feature ? 104 : 84} />
      <h3>
        {member.title ? `${member.title} ` : ''}
        {member.name}
      </h3>
      <p className="person-card__role">{member.position}</p>
      {term(member) && <p className="person-card__dept">{term(member)}</p>}
      {member.bio && <p className="person-card__quote">{member.bio}</p>}
      {member.showEmail && member.email && (
        <a className="small" href={`mailto:${member.email}`}>
          {member.email}
        </a>
      )}
    </article>
  );
}

export default function BoardPage() {
  const [members, setMembers] = useState(null);

  useEffect(() => lms.subscribeSchoolBoard(setMembers, () => setMembers([])), []);

  const { leadership, others } = useMemo(() => {
    const serving = (members || []).filter((member) => member.active !== false);
    return {
      leadership: serving.filter((member) => LEADERSHIP.includes(member.position)),
      others: serving.filter((member) => !LEADERSHIP.includes(member.position))
    };
  }, [members]);

  return (
    <main className="page">
      <header className="page-hero">
        <p className="eyebrow">Governance</p>
        <h1>School Board</h1>
        <p className="lede">
          The School Board brings parents, teachers, learners and the community together with the principal to guide the governance and
          development of Okatana Secondary School.
        </p>
      </header>

      <section className="container section">
        {members === null ? (
          <Spinner label="Loading the school board" />
        ) : leadership.length + others.length === 0 ? (
          <EmptyState title="The school board has not been published yet">Board members will be introduced here by the school.</EmptyState>
        ) : (
          <>
            {leadership.length > 0 && (
              <>
                <h2 className="section-title">Board leadership</h2>
                <div className="people-grid people-grid--feature">
                  {leadership.map((member) => (
                    <BoardCard key={member.id} member={member} feature />
                  ))}
                </div>
              </>
            )}
            {others.length > 0 && (
              <>
                <h2 className="section-title">Members</h2>
                <div className="people-grid">
                  {others.map((member) => (
                    <BoardCard key={member.id} member={member} />
                  ))}
                </div>
              </>
            )}
          </>
        )}
      </section>

      <section className="section section--tint">
        <div className="container narrow">
          <h2 className="section-title">Contacting the board</h2>
          <p>
            Letters to the School Board can be handed in at the school office or sent to Private Bag 5544, Oshakati, marked for the attention of the
            Board Secretary. You can also email info@okatanass.com.
          </p>
        </div>
      </section>
    </main>
  );
}
