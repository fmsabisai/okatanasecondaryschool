import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import HeroCarousel from '../../components/HeroCarousel.jsx';
import NoticeBoard from '../../components/NoticeBoard.jsx';
import TimetableViewer from '../../components/TimetableViewer.jsx';
import LiveFeed from '../../components/LiveFeed.jsx';
import { Avatar } from '../../components/ui.jsx';
import { staffDirectory } from '../../services/staffDirectory.js';
import { lms } from '../../services/lmsService.js';

const FACTS = [
  { value: '1932', label: 'Founded by missionaries' },
  { value: '3rd', label: 'Nationally, 2024 senior secondary & AS ratings' },
  { value: '1st', label: 'In the Oshana Region' },
  { value: '8 – AS', label: 'Grades 8 to 11 and AS level' }
];

const VALUES = ['Integrity', 'Teamwork', 'Commitment', 'Accountability', 'Professionalism', 'Respect', 'Empathy'];

export default function Home() {
  const [staff, setStaff] = useState([]);
  const [lrc, setLrc] = useState([]);

  useEffect(() => staffDirectory.subscribePeople(setStaff), []);
  useEffect(() => lms.subscribeLrc(setLrc, () => setLrc([])), []);

  return (
    <main>
      <HeroCarousel />
      <NoticeBoard mode="ticker" />

      <section className="facts container" aria-label="Okatana at a glance">
        {FACTS.map((fact) => (
          <div key={fact.label} className="fact">
            <strong>{fact.value}</strong>
            <span>{fact.label}</span>
          </div>
        ))}
      </section>

      <section className="container section split">
        <div>
          <p className="eyebrow">Our purpose</p>
          <h2 className="section-title">To be the school of excellence in providing quality inclusive education.</h2>
          <p className="lede">
            Our mission is to provide accessible, equitable and inclusive quality education to every learner who walks through our gates
            at Ekuku, Okatana.
          </p>
          <ul className="value-list">
            {VALUES.map((value) => (
              <li key={value}>{value}</li>
            ))}
          </ul>
        </div>
        <div className="card card--accent">
          <h3>Admissions</h3>
          <p>
            Grade 8 application forms are available online and at the school office. Application dates for each new intake are posted on the
            notice board.
          </p>
          <div className="button-row">
            <Link to="/notices" className="button">
              Check the notice board
            </Link>
            <a href="tel:+26465221310" className="button button--ghost">
              Call 065 221 310
            </a>
          </div>
        </div>
      </section>

      <section className="section section--tint">
        <div className="container split split--wide-left">
          <div>
            <div className="section-head">
              <h2 className="section-title">Notice board</h2>
              <Link to="/notices" className="link-arrow">
                All notices
              </Link>
            </div>
            <NoticeBoard maxItems={4} />
          </div>
          <aside>
            <div className="section-head">
              <h2 className="section-title">Live updates</h2>
              <Link to="/gallery#live" className="link-arrow">
                Media
              </Link>
            </div>
            <LiveFeed maxItems={5} compact />
          </aside>
        </div>
      </section>

      <section className="container section">
        <div className="section-head">
          <div>
            <p className="eyebrow">Academics</p>
            <h2 className="section-title">Class timetables</h2>
          </div>
          <Link to="/timetables" className="link-arrow">
            Full timetable page
          </Link>
        </div>
        <TimetableViewer allowClassPicker />
      </section>

      <section className="section section--tint">
        <div className="container">
          <div className="section-head">
            <div>
              <p className="eyebrow">People</p>
              <h2 className="section-title">Our teaching staff</h2>
            </div>
            <Link to="/staff" className="link-arrow">
              Staff directory
            </Link>
          </div>
          {staff.length === 0 ? (
            <p className="muted">Staff profiles will appear here once teachers complete their portal profiles.</p>
          ) : (
            <div className="people-grid">
              {staff.slice(0, 8).map((person) => (
                <article key={person.id} className="person-card">
                  <Avatar name={person.displayName} photoURL={person.photoURL} size={72} />
                  <h3>{person.displayName}</h3>
                  <p className="person-card__role">{person.position || 'Teacher'}</p>
                  {person.subjects && person.subjects.length > 0 && <p className="person-card__subjects">{person.subjects.join(' · ')}</p>}
                </article>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="container section">
        <div className="section-head">
          <div>
            <p className="eyebrow">Learner leadership</p>
            <h2 className="section-title">Learner Representative Council</h2>
          </div>
          <span className="button-row">
            <Link to="/lrc" className="link-arrow">
              Meet the LRC
            </Link>
            <Link to="/board" className="link-arrow">
              School board
            </Link>
          </span>
        </div>
        {lrc.length === 0 ? (
          <p className="muted">The current LRC will be introduced here after the council is announced.</p>
        ) : (
          <div className="people-grid">
            {lrc.slice(0, 4).map((member) => (
              <article key={member.id} className="person-card person-card--lrc">
                <Avatar name={member.name} photoURL={member.photoURL} size={72} />
                <h3>{member.name}</h3>
                <p className="person-card__role">{Array.isArray(member.portfolios) ? member.portfolios.join(' · ') || 'Council member' : member.portfolio}</p>
                {member.className && <p className="person-card__subjects">Class {member.className}</p>}
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="cta-band">
        <div className="container cta-band__inner">
          <div>
            <h2>Parents, learners and teachers</h2>
            <p>Follow marks, attendance, tasks and class announcements live in the Okatana portal.</p>
          </div>
          <Link to="/portal/login" className="button button--light">
            Go to the portal
          </Link>
        </div>
      </section>
    </main>
  );
}
