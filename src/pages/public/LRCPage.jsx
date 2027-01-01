import React, { useEffect, useMemo, useState } from 'react';
import { lms } from '../../services/lmsService.js';
import NoticeBoard, { NoticeCard } from '../../components/NoticeBoard.jsx';
import { EmptyState, Spinner } from '../../components/ui.jsx';
import { PageHero, SectionHead } from '../../components/Sign.jsx';
import { CouncilTile } from '../../components/StaffTiles.jsx';

export function lrcRoleText(member) {
  if (Array.isArray(member.portfolios)) return member.portfolios.length ? member.portfolios.join(' · ') : 'Council member';
  return member.portfolio || 'Council member';
}

const LRC_ICONS = [[/head (boy|girl)|president|chair/i, 'medal'], [/sport/i, 'soccer-ball'], [/academ|education/i, 'graduation-cap'], [/hostel|board/i, 'bed'], [/health|welfare/i, 'hand-heart'], [/secretary|media|information/i, 'megaphone'], [/treasurer|finance/i, 'coins'], [/environment|clean/i, 'leaf'], [/cultur|entertain/i, 'sparkle'], [/disciplin|safety/i, 'shield-check']];

/** A member of the council, in the look of the staff cards. */
export const LrcCard = ({ member }) => (
  <CouncilTile
    name={member.name}
    photoURL={member.photoURL}
    role={lrcRoleText(member)}
    icon={(LRC_ICONS.find(([rule]) => rule.test(lrcRoleText(member))) || [0, 'star'])[1]}
    lines={[member.className ? `Class ${member.className}` : member.grade ? `Grade ${member.grade}` : '']}
    quote={member.message}
  />
);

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

  const renderCard = (member) => <LrcCard key={member.id} member={member} />;

  return (
    <main className="page">
      <PageHero icon="users-four" title="Learner Representative Council">
        The LRC represents learners' voices to the school management and leads by example in living our school values.
      </PageHero>

      <section className="container section">
        {members === null ? (
          <Spinner label="Loading the LRC" />
        ) : members.length === 0 ? (
          <EmptyState title="The LRC has not been published yet">The new council will be introduced here once it is announced.</EmptyState>
        ) : (
          <>
            {executive.length > 0 && (
              <>
                <SectionHead icon="medal" title="Executive" />
                <div className="staff-tiles">{executive.map(renderCard)}</div>
              </>
            )}
            {council.length > 0 && (
              <>
                <SectionHead icon="users-three" title="Council members" />
                <div className="staff-tiles">{council.map(renderCard)}</div>
              </>
            )}
          </>
        )}
      </section>

      <section className="section section--tint">
        <div className="container">
          <SectionHead icon="megaphone" title="LRC updates" />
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
        <NoticeCard key={notice.id} notice={notice} />
      ))}
    </ul>
  );
}
