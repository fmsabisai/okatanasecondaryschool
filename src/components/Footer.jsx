import React, { useEffect, useState } from 'react';
import { SchoolCrest } from './Navbar.jsx';
import KeyButton from './KeyButton.jsx';
import { chat } from '../services/chatService.js';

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
