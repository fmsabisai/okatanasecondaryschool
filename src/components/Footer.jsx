import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { SchoolCrest } from './Navbar.jsx';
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
          <SchoolCrest size={52} />
          <div>
            <strong>Okatana Secondary School</strong>
            <p>Striving for Success</p>
            <p className="footer__muted">Ekuku, Okatana · Oshakati Circuit · Oshana Region, Namibia</p>
          </div>
        </div>

        <div>
          <h3>Contact the office</h3>
          <ul className="footer__list">
            <li>
              <a href="tel:+26465221310">065 221 310</a>
            </li>
            <li>
              <a href="https://wa.me/264811242326" target="_blank" rel="noreferrer">
                WhatsApp +264 81 124 2326
              </a>
            </li>
            <li>
              <a href="mailto:info@okatanass.com">info@okatanass.com</a>
            </li>
            <li>Private Bag 5544, Oshakati</li>
          </ul>
        </div>

        <div>
          <h3>Explore</h3>
          <ul className="footer__list">
            <li>
              <Link to="/notices">Notice board</Link>
            </li>
            <li>
              <Link to="/timetables">Class timetables</Link>
            </li>
            <li>
              <Link to="/staff">Staff directory</Link>
            </li>
            <li>
              <Link to="/hostel">Hostel &amp; boarding</Link>
            </li>
            <li>
              <Link to="/gallery">Gallery &amp; campus tour</Link>
            </li>
          </ul>
        </div>

        <div>
          <h3>Portal</h3>
          <ul className="footer__list">
            <li>
              <Link to="/portal/login">Teacher, learner &amp; parent login</Link>
            </li>
            <li>
              <Link to="/guide">Guide with videos and pictures</Link>
            </li>
            <li className="footer__muted">Accounts are issued by the principal's office.</li>
            {online !== null && (
              <li className="footer__online">
                <span className="live-dot" aria-hidden="true" /> {online} {online === 1 ? 'person' : 'people'} on the site now
              </li>
            )}
          </ul>
        </div>
      </div>
      <div className="footer__base container">
        <span>© {new Date().getFullYear()} Okatana Secondary School</span>
        <span>Integrity · Teamwork · Commitment · Accountability · Professionalism · Respect · Empathy</span>
      </div>
    </footer>
  );
}
