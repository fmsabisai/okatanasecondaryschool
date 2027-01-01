import React, { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useSession } from '../context/SessionContext.jsx';
import { authRepository, ROLE_HOME } from '../services/authService.js';
import { rolesLabel } from '../services/roles.js';
import ThemeToggle from './ThemeToggle.jsx';
import { asset } from '../utils/asset.js';

const PUBLIC_LINKS = [
  { to: '/', label: 'Home', end: true },
  { to: '/notices', label: 'Notices' },
  { to: '/timetables', label: 'Timetables' },
  { to: '/staff', label: 'Staff' },
  { to: '/lrc', label: 'LRC' },
  { to: '/board', label: 'Board' },
  { to: '/hostel', label: 'Hostel' },
  { to: '/extra-curricular', label: 'Activities' },
  { to: '/gallery', label: 'Gallery' },
  { to: '/guide', label: 'Guide' }
];

/** The official Okatana Secondary School crest (public/logo.png). `size` is the rendered height in pixels. */
export function SchoolCrest({ size = 40, large = false }) {
  const width = Math.round((size * 465) / 519);
  return (
    <img
      className="crest"
      src={large || size > 96 ? asset('logo.png') : asset('logo-128.png')}
      width={width}
      height={size}
      alt=""
      decoding="async"
    />
  );
}

export default function Navbar() {
  const [open, setOpen] = useState(false);
  const { status, role, roles, profile, user } = useSession();
  const location = useLocation();
  const navigate = useNavigate();
  const inPortal = location.pathname.startsWith('/portal');

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  const handleSignOut = async () => {
    await authRepository.signOut();
    navigate('/portal/login');
  };

  const signedIn = status === 'signedIn';
  const homePath = ROLE_HOME[role];

  return (
    <header className={`navbar ${inPortal ? 'navbar--portal' : ''}`}>
      <div className="navbar__inner container">
        <Link to="/" className="brand" aria-label="Okatana Secondary School home">
          <SchoolCrest size={50} />
          <span className="brand__text">
            <span className="brand__name">Okatana</span>
            <span className="brand__tag">Secondary School</span>
          </span>
        </Link>

        <button
          type="button"
          className="navbar__toggle"
          aria-expanded={open}
          aria-controls="primary-navigation"
          onClick={() => setOpen((value) => !value)}
        >
          <span className="sr-only">{open ? 'Close menu' : 'Open menu'}</span>
          <span className="navbar__burger" aria-hidden="true" />
        </button>

        <nav id="primary-navigation" className={`navbar__links ${open ? 'is-open' : ''}`} aria-label="Main">
          {PUBLIC_LINKS.map((link) => (
            <NavLink key={link.to} to={link.to} end={link.end} className={({ isActive }) => (isActive ? 'is-active' : '')}>
              {link.label}
            </NavLink>
          ))}
          <ThemeToggle showLabel />
          <div className="navbar__account">
            {signedIn && homePath ? (
              <>
                <NavLink to={homePath} className="button button--small">
                  My portal
                </NavLink>
                <span className="navbar__who" title={user?.email}>
                  {profile?.displayName || user?.email}
                  <small>{rolesLabel(roles)}</small>
                </span>
                <button type="button" className="button button--ghost button--small" onClick={handleSignOut}>
                  Sign out
                </button>
              </>
            ) : signedIn ? (
              <button type="button" className="button button--ghost button--small" onClick={handleSignOut}>
                Sign out
              </button>
            ) : (
              <NavLink to="/portal/login" className="button button--small">
                Portal login
              </NavLink>
            )}
          </div>
        </nav>
      </div>
    </header>
  );
}
