import React, { useEffect, useMemo, useState } from 'react';
import { lms } from '../../services/lmsService.js';
import NoticeBoard from '../../components/NoticeBoard.jsx';
import { Avatar, EmptyState, Spinner } from '../../components/ui.jsx';

export function lrcRoleText(member) {
  if (Array.isArray(member.portfolios)) return member.portfolios.length ? member.portfolios.join(' · ') : 'Council member';
  return member.portfolio || 'Council member';
}

export default function LRCPage() {
  const [members, setMembers] = useState(null);

  useEffect(() => lms.subscribeLrc(setMembers, () => setMembers([])), []);

  const { executive, council } = useMemo(() => {
    const list = members || [];
    return {
      executive: list.filter((member) => member.executive),
      council: list.filter((member) => !member.executive)
    };
  }, [members]);

  const renderCard = (member) => (
    <article key={member.id} className="person-card person-card--lrc">
      <Avatar name={member.name} photoURL={member.photoURL} size={96} />
      <h3>{member.name}</h3>
      <p className="person-card__role">{lrcRoleText(member)}</p>
      {(member.className || member.grade) && <p className="person-card__dept">{member.className ? `Class ${member.className}` : `Grade ${member.grade}`}</p>}
      {member.message && <blockquote className="person-card__quote">“{member.message}”</blockquote>}
    </article>
  );

  return (
    <main className="page">
      <header className="page-hero">
        <p className="eyebrow">Learner leadership</p>
        <h1>Learner Representative Council</h1>
        <p className="lede">The LRC represents learners' voices to the school management and leads by example in living our school values.</p>
      </header>

      <section className="container section">
        {members === null ? (
          <Spinner label="Loading the LRC" />
        ) : members.length === 0 ? (
          <EmptyState title="The LRC has not been published yet">The new council will be introduced here once it is announced.</EmptyState>
        ) : (
          <>
            {executive.length > 0 && (
              <>
                <h2 className="section-title">Executive</h2>
                <div className="people-grid people-grid--feature">{executive.map(renderCard)}</div>
              </>
            )}
            {council.length > 0 && (
              <>
                <h2 className="section-title">Council members</h2>
                <div className="people-grid">{council.map(renderCard)}</div>
              </>
            )}
          </>
        )}
      </section>

      <section className="section section--tint">
        <div className="container">
          <h2 className="section-title">LRC updates</h2>
          <LrcNotices />
        </div>
      </section>
    </main>
  );
}

function LrcNotices() {
  return <NoticeBoardFiltered category="LRC" />;
}

function NoticeBoardFiltered({ category }) {
  const [notices, setNotices] = useState(null);
  useEffect(
    () =>
      lms.subscribePublicNotices(
        (list) => setNotices(list.filter((notice) => String(notice.category).toLowerCase() === category.toLowerCase())),
        () => setNotices([])
      ),
    [category]
  );
  if (notices === null) return <Spinner label="Loading updates" />;
  if (notices.length === 0) {
    return (
      <>
        <p className="muted">No LRC announcements yet. General school notices:</p>
        <NoticeBoard maxItems={3} />
      </>
    );
  }
  return (
    <ul className="notice-list">
      {notices.map((notice) => (
        <li key={notice.id} className="notice-card">
          <h3>{notice.title}</h3>
          <p className="notice-card__body">{notice.body}</p>
          <p className="notice-card__author">— {notice.authorName}</p>
        </li>
      ))}
    </ul>
  );
}
