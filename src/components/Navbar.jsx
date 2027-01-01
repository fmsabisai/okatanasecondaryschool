import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useSession } from '../context/SessionContext.jsx';
import { authRepository, ROLE_HOME } from '../services/authService.js';
import { rolesLabel } from '../services/roles.js';
import ThemeToggle from './ThemeToggle.jsx';
import { asset } from '../utils/asset.js';
import Icon from './Icon.jsx';

const PUBLIC_LINKS = [
  { to: '/', icon: 'house-line', label: 'Home', end: true },
  { to: '/notices', icon: 'megaphone', label: 'Notices' },
  { to: '/timetables', icon: 'calendar-dots', label: 'Timetables' },
  { to: '/staff', icon: 'chalkboard-teacher', label: 'Staff' },
  { to: '/lrc', icon: 'users-four', label: 'LRC' },
  { to: '/board', icon: 'buildings', label: 'Board' },
  { to: '/hostel', icon: 'bed', label: 'Hostel' },
  { to: '/extra-curricular', icon: 'soccer-ball', label: 'Activities' },
  { to: '/gallery', icon: 'images-square', label: 'Gallery' },
  { to: '/guide', icon: 'play-circle', label: 'Guide' }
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

/** The pennant in the school colours hangs at the page you are on, and glides to the link under the pointer. */
function Links() {
  const row = useRef(null);
  const [place, setPlace] = useState(null);
  const [near, setNear] = useState('');
  const { pathname } = useLocation();
  const on = PUBLIC_LINKS.find((link) => (link.end ? pathname === link.to : pathname.startsWith(link.to)))?.to || '';
  const shown = near || on;
  useLayoutEffect(() => {
    const measure = () => {
      const link = shown && row.current?.querySelector(`[data-to="${shown}"]`);
      setPlace(link ? { left: link.offsetLeft - 4, width: link.offsetWidth + 8 } : null);
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(row.current);
    return () => watch.disconnect();
  }, [shown]);
  return (
    <div className="navbar__pages" ref={row} onPointerLeave={() => setNear('')}>
      <span className={`pennant ${place ? 'is-up' : ''}`} style={place ? { '--left': `${place.left}px`, '--width': `${place.width}px` } : undefined} aria-hidden="true" />
      {PUBLIC_LINKS.map((link) => (
        <NavLink
          key={link.to}
          to={link.to}
          end={link.end}
          data-to={link.to}
          className={({ isActive }) => `${isActive ? 'is-active' : ''} ${shown === link.to ? 'is-under' : ''}`}
          onPointerEnter={(event) => event.pointerType === 'mouse' && setNear(link.to)}
          onFocus={(event) => event.currentTarget.matches(':focus-visible') && setNear(link.to)}
          onBlur={() => setNear('')}
        >
          <Icon name={link.icon} size={22} />
          {link.label}
        </NavLink>
      ))}
    </div>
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
          <Links />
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
