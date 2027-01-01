import React, { useEffect, useMemo, useState } from 'react';
import { lms } from '../../services/lmsService.js';
import { EmptyState, Spinner } from '../../components/ui.jsx';
import { PageHero, SectionHead } from '../../components/Sign.jsx';
import KeyButton from '../../components/KeyButton.jsx';
import { CouncilTile } from '../../components/StaffTiles.jsx';

const LEADERSHIP = ['Chairperson', 'Vice-Chairperson', 'Secretary', 'Treasurer'];

const year = (date) => String(date || '').slice(0, 4);
function term(member) {
  const [from, to] = [year(member.termStart), year(member.termEnd)];
  return from && to ? (from === to ? `In office ${from}` : `In office ${from} to ${to}`) : from ? `In office since ${from}` : to ? `In office until ${to}` : '';
}

const BOARD_ICONS = [[/chair/i, 'medal'], [/secretary/i, 'pencil-simple'], [/treasurer/i, 'coins'], [/principal/i, 'graduation-cap'], [/parent/i, 'users'], [/teacher/i, 'chalkboard-teacher'], [/learner/i, 'student'], [/community/i, 'handshake']];

const BoardCard = ({ member }) => (
  <CouncilTile
    name={`${member.title ? `${member.title} ` : ''}${member.name}`}
    photoURL={member.photoURL}
    role={member.position}
    icon={(BOARD_ICONS.find(([rule]) => rule.test(member.position)) || [0, 'buildings'])[1]}
    lines={[term(member)]}
    quote={member.bio}
  >
    {member.showEmail && member.email && <a href={`mailto:${member.email}`}>{member.email}</a>}
  </CouncilTile>
);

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
      <PageHero icon="buildings" title="School Board">
        The School Board brings parents, teachers, learners and the community together with the principal to guide the governance and
          development of Okatana Secondary School.
      </PageHero>

      <section className="container section">
        {members === null ? (
          <Spinner label="Loading the school board" />
        ) : leadership.length + others.length === 0 ? (
          <EmptyState title="The school board has not been published yet">Board members will be introduced here by the school.</EmptyState>
        ) : (
          <>
            {leadership.length > 0 && (
              <>
                <SectionHead icon="medal" title="Board leadership" />
                <div className="staff-tiles">
                  {leadership.map((member) => (
                    <BoardCard key={member.id} member={member} />
                  ))}
                </div>
              </>
            )}
            {others.length > 0 && (
              <>
                <SectionHead icon="users-three" title="Members" />
                <div className="staff-tiles">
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
        <div className="container split split--middle">
          <div>
            <SectionHead icon="envelope-simple" title="Contacting the board" />
            <p className="lede">Letters to the School Board can be handed in at the school office or sent by post, marked for the attention of the Board Secretary.</p>
          </div>
          <div className="key-list">
            <KeyButton paper icon="envelope-simple" label="Email" value="info@okatanass.com" move="send" href="mailto:info@okatanass.com" />
            <KeyButton paper icon="map-pin" label="School office, Okatana" value="By post: Private Bag 5544, Oshakati" move="drop" href="https://www.google.com/maps/dir/?api=1&destination=-17.7418356%2C15.7130234" />
          </div>
        </div>
      </section>
    </main>
  );
}
