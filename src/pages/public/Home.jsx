import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import HeroCarousel from '../../components/HeroCarousel.jsx';
import NoticeBoard from '../../components/NoticeBoard.jsx';
import TimetableViewer from '../../components/TimetableViewer.jsx';
import LiveFeed from '../../components/LiveFeed.jsx';
import KeyButton from '../../components/KeyButton.jsx';
import { Emblem, SectionHead } from '../../components/Sign.jsx';
import { LrcCard } from './LRCPage.jsx';
import StaffTiles, { useStaffCard } from '../../components/StaffTiles.jsx';
import { staffDirectory } from '../../services/staffDirectory.js';
import { lms } from '../../services/lmsService.js';
import { asset } from '../../utils/asset.js';
import useParallax from '../../components/useParallax.js';

const FACTS = [
  { icon: 'church', from: 1900, value: 1932, label: 'Founded by missionaries' },
  { icon: 'ranking', from: 50, value: 3, ordinal: true, label: 'Nationally, 2024 senior secondary and AS ratings' },
  { icon: 'trophy', from: 9, value: 1, ordinal: true, label: 'In the Oshana Region' },
  { icon: 'graduation-cap', text: '8 – AS', label: 'Grades 8 to 11 and AS level' }
];

const VALUES = [
  ['Integrity', 'shield-check'],
  ['Teamwork', 'users-three'],
  ['Commitment', 'target'],
  ['Accountability', 'scales'],
  ['Professionalism', 'briefcase'],
  ['Respect', 'handshake'],
  ['Empathy', 'hand-heart']
];

const ending = (number) => (number % 100 > 10 && number % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][number % 10] || 'th');

/** Counts to the number once, when it comes into view: the school went from 50th to 3rd. */
function Count({ from, value, ordinal, text }) {
  const place = useRef(null);
  const [now, setNow] = useState(value);
  useEffect(() => {
    if (text || window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return undefined;
    let frame = 0;
    const watch = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      watch.disconnect();
      const start = performance.now();
      const step = (time) => {
        const part = Math.min(1, (time - start) / 1500);
        setNow(Math.round(from + (value - from) * (1 - (1 - part) ** 4)));
        if (part < 1) frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    }, { threshold: 0.6 });
    watch.observe(place.current);
    return () => { watch.disconnect(); cancelAnimationFrame(frame); };
  }, [from, value, text]);
  return <strong ref={place} aria-label={text || `${value}${ordinal ? ending(value) : ''}`}>{text || now}{!text && ordinal && <sup>{ending(now)}</sup>}</strong>;
}

/** Shields far behind the text of a section. They pass more slowly than the page. */
function Behind({ side = 'right' }) {
  return (
    <span className={`behind behind--${side}`} aria-hidden="true">
      <i /><i />
    </span>
  );
}

export default function Home() {
  const page = useRef(null);
  useParallax(page);
  const [staff, setStaff] = useState([]);
  const [timetables, setTimetables] = useState([]);
  const [lrc, setLrc] = useState([]);

  useEffect(() => staffDirectory.subscribePeople(setStaff), []);
  useEffect(() => staffDirectory.subscribeTimetables(setTimetables), []);
  const { show, card } = useStaffCard({ staff, order: staff, timetables });
  useEffect(() => lms.subscribeLrc(setLrc, () => setLrc([])), []);

  return (
    <main ref={page} className="home">
      <HeroCarousel />
      <NoticeBoard mode="ticker" />

      <section className="container" aria-label="Okatana at a glance">
        <div className="honours">
          {FACTS.map((fact) => (
            <div key={fact.label} className="honours__one turns">
              <Emblem icon={fact.icon} size={78} />
              <p>
                <Count {...fact} />
                <span>{fact.label}</span>
              </p>
            </div>
          ))}
        </div>
      </section>

      <section className="section has-depth" data-depth="">
        <Behind side="left" />
        <div className="container purpose">
          <div className="purpose__text">
            <h2>To be the school of excellence in providing quality inclusive education.</h2>
            <p className="lede">
              Our mission is to provide accessible, equitable and inclusive quality education to every learner who walks through our gates
              at Ekuku, Okatana.
            </p>
          </div>
          <div className="admissions">
            <div>
              <h3>Admissions</h3>
              <p>Grade 8 application forms are available online and at the school office. Application dates for each new intake are posted on the notice board.</p>
              <div className="key-list">
                <KeyButton main icon="megaphone" label="Check the notice board" value="Dates for the new intake" move="ring" to="/notices" />
                <KeyButton icon="phone-call" label="Call the office" value="065 221 310" move="ring" href="tel:+26465221310" />
              </div>
            </div>
            <div className="admissions__view" aria-hidden="true"><span><img src={asset('home/trees-960.webp')} alt="" loading="lazy" decoding="async" /></span></div>
          </div>
          <ul className="values" aria-label="Our values">
            {VALUES.map(([value, icon]) => (
              <li key={value} className="turns"><Emblem icon={icon} size={66} />{value}</li>
            ))}
          </ul>
        </div>
      </section>

      <section className="section section--tint has-depth" data-depth="">
        <Behind />
        <div className="container split split--wide-left">
          <div>
            <SectionHead icon="megaphone" title="Notice board">
              <Link to="/notices" className="link-arrow">All notices</Link>
            </SectionHead>
            <NoticeBoard maxItems={4} />
          </div>
          <aside>
            <SectionHead icon="bell-ringing" title="Live updates">
              <Link to="/gallery#live" className="link-arrow">Media</Link>
            </SectionHead>
            <LiveFeed maxItems={5} compact />
          </aside>
        </div>
      </section>

      <section className="section has-depth" data-depth="">
        <Behind side="left" />
        <div className="container">
          <SectionHead icon="calendar-dots" title="Class timetables">
            <Link to="/timetables" className="link-arrow">Full timetable page</Link>
          </SectionHead>
          <TimetableViewer allowClassPicker />
        </div>
      </section>

      <section className="section section--tint has-depth" data-depth="">
        <Behind />
        <div className="container">
          <SectionHead icon="chalkboard-teacher" title="Our teaching staff">
            <Link to="/staff" className="link-arrow">Staff directory</Link>
          </SectionHead>
          {staff.length === 0 ? (
            <p className="muted">Staff profiles will appear here once teachers complete their portal profiles.</p>
          ) : (
            <StaffTiles people={staff.filter((person) => !person.vacant).slice(0, 8)} timetables={timetables} onSelect={show} />
          )}
        </div>
      </section>

      <section className="container section">
        <SectionHead icon="users-four" title="Learner Representative Council">
          <span className="button-row">
            <Link to="/lrc" className="link-arrow">Meet the LRC</Link>
            <Link to="/board" className="link-arrow">School board</Link>
          </span>
        </SectionHead>
        {lrc.length === 0 ? (
          <p className="muted">The current LRC will be introduced here after the council is announced.</p>
        ) : (
          <div className="staff-tiles">{lrc.slice(0, 4).map((member) => <LrcCard key={member.id} member={member} />)}</div>
        )}
      </section>

      <section className="cta-band has-depth" data-depth="">
        <img
          className="cta-band__view"
          src={asset('home/campus-960.webp')}
          srcSet={`${asset('home/campus-960.webp')} 960w, ${asset('home/campus-1920.webp')} 1920w`}
          sizes="100vw"
          alt=""
          loading="lazy"
          decoding="async"
        />
        <div className="container cta-band__inner">
          <div>
            <h2>Parents, learners and teachers</h2>
            <p>Follow marks, attendance, tasks and class announcements live in the Okatana portal.</p>
          </div>
          <KeyButton main icon="sign-in" label="Open the portal" value="Teachers, learners and parents" move="enter" to="/portal/login" />
        </div>
      </section>
      {card}
    </main>
  );
}
