import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { SchoolCrest } from './Navbar.jsx';
import Icon from './Icon.jsx';
import { chat } from '../services/chatService.js';

// The light on a button follows the pointer.
const follow = (event) => {
  const box = event.currentTarget.getBoundingClientRect();
  event.currentTarget.style.setProperty('--x', `${event.clientX - box.left}px`);
  event.currentTarget.style.setProperty('--y', `${event.clientY - box.top}px`);
};

/** A button with a small shield that turns around like the school crest. `move` is what the icon does on the other side. */
function KeyButton({ icon, label, value, move = 'pop', to, href, main = false }) {
  const inside = (
    <>
      <span className="key__shield" aria-hidden="true">
        <span className="key__side"><Icon name={icon} size={26} /></span>
        <span className={`key__side key__side--back key__side--${move}`}><Icon name={icon} size={26} /></span>
      </span>
      <span className="key__text">
        <strong>{label}</strong>
        {value && <small>{value}</small>}
      </span>
    </>
  );
  const common = { className: `key ${main ? 'key--main' : ''}`, onPointerMove: follow };
  if (to) return <Link to={to} {...common}>{inside}</Link>;
  return <a href={href} {...common} {...(/^https/.test(href) ? { target: '_blank', rel: 'noreferrer' } : {})}>{inside}</a>;
}

export default function Footer() {
  const [online, setOnline] = useState(null);

  useEffect(() => {
    const stopTracking = chat.trackPublicVisitor();
    const stopCount = chat.subscribePublicVisitorCount(setOnline);
    return () => {
      stopTracking();
      stopCount();
    };
  }, []);

  return (
    <footer className="footer">
      <div className="container footer__grid">
        <div className="footer__brand">
          <div className="footer__name">
            <SchoolCrest size={64} />
            <div>
              <strong>Okatana Secondary School</strong>
              <p>Striving for Success</p>
            </div>
          </div>
          <p className="footer__muted">Ekuku, Okatana, Oshakati Circuit, Oshana Region, Namibia. Private Bag 5544, Oshakati.</p>
          <KeyButton main icon="sign-in" label="Open the portal" value="Teachers, learners and parents" move="enter" to="/portal/login" />
          <KeyButton icon="play-circle" label="Guide" value="Videos and pictures of every step" to="/guide" />
          {online !== null && (
            <p className="footer__online">
              <span className="live-dot" aria-hidden="true" /> {online} {online === 1 ? 'person' : 'people'} on the site now
            </p>
          )}
        </div>

        <div>
          <h3>Contact the office</h3>
          <div className="footer__keys">
            <KeyButton icon="phone-call" label="Call" value="065 221 310" move="ring" href="tel:+26465221310" />
            <KeyButton icon="whatsapp-logo" label="WhatsApp" value="+264 81 124 2326" move="ring" href="https://wa.me/264811242326" />
            <KeyButton icon="envelope-simple" label="Email" value="info@okatanass.com" move="send" href="mailto:info@okatanass.com" />
            <KeyButton icon="map-pin" label="Find us" value="Directions on Google Maps" move="drop" href="https://www.google.com/maps/dir/?api=1&destination=-17.7418356%2C15.7130234" />
          </div>
        </div>

        <div>
          <h3>Explore</h3>
          <div className="footer__keys footer__keys--two">
            <KeyButton icon="megaphone" label="Notices" move="ring" to="/notices" />
            <KeyButton icon="calendar-dots" label="Timetables" to="/timetables" />
            <KeyButton icon="users-three" label="Staff" to="/staff" />
            <KeyButton icon="users-four" label="LRC" to="/lrc" />
            <KeyButton icon="bed" label="Hostel" to="/hostel" />
            <KeyButton icon="soccer-ball" label="Activities" move="roll" to="/extra-curricular" />
            <KeyButton icon="images-square" label="Gallery" to="/gallery" />
            <KeyButton icon="buildings" label="School board" to="/board" />
          </div>
        </div>
      </div>
      <div className="footer__base container">
        <span>© {new Date().getFullYear()} Okatana Secondary School</span>
        <span>Integrity, teamwork, commitment, accountability, professionalism, respect, empathy</span>
      </div>
    </footer>
  );
}
