import React, { useEffect, useState } from 'react';

/**
 * Light / dark theme switch.
 *
 * The choice is remembered on this device (localStorage) and applied as
 * <html data-theme="light|dark">. Until a visitor chooses, the site follows the
 * device's own setting. index.html applies a saved choice before the page draws,
 * so there is no flash of the wrong theme on load.
 */

const STORAGE_KEY = 'okatana.theme';
const THEME_COLORS = { light: '#1b4a8a', dark: '#0d1524' };

function systemTheme() {
  return typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function savedTheme() {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return value === 'light' || value === 'dark' ? value : null;
  } catch (error) {
    return null;
  }
}

function applyTheme(theme, animate) {
  const root = document.documentElement;
  if (animate) {
    root.classList.add('theme-transition');
    window.setTimeout(() => root.classList.remove('theme-transition'), 300);
  }
  root.setAttribute('data-theme', theme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', THEME_COLORS[theme]);
}

export default function ThemeToggle({ showLabel = false }) {
  const [theme, setTheme] = useState(() => (typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme')) || savedTheme() || systemTheme());

  useEffect(() => {
    applyTheme(theme, false);
  }, []);

  // Follow the device setting while the visitor has not chosen a theme themselves.
  useEffect(() => {
    if (!window.matchMedia) return undefined;
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => {
      if (!savedTheme()) {
        const next = query.matches ? 'dark' : 'light';
        applyTheme(next, true);
        setTheme(next);
      }
    };
    query.addEventListener ? query.addEventListener('change', onChange) : query.addListener(onChange);
    return () => (query.removeEventListener ? query.removeEventListener('change', onChange) : query.removeListener(onChange));
  }, []);

  const toggle = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    applyTheme(next, true);
    setTheme(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch (error) {
      // Private browsing: the theme still changes for this visit.
    }
  };

  const label = theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';

  return (
    <span className="navbar__theme">
      <button type="button" className="theme-toggle" onClick={toggle} aria-label={label} title={label}>
        {theme === 'dark' ? (
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <circle cx="12" cy="12" r="4.5" />
            <path d="M12 2v2.5M12 19.5V22M4.2 4.2l1.8 1.8M18 18l1.8 1.8M2 12h2.5M19.5 12H22M4.2 19.8 6 18M18 6l1.8-1.8" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M20.5 14.6A8.5 8.5 0 0 1 9.4 3.5a.6.6 0 0 0-.8-.7A9.5 9.5 0 1 0 21.2 15.4a.6.6 0 0 0-.7-.8Z" />
          </svg>
        )}
      </button>
      {showLabel && <span className="navbar__theme-label">{theme === 'dark' ? 'Light theme' : 'Dark theme'}</span>}
    </span>
  );
}
