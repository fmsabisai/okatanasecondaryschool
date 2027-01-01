import React from 'react';
import { NavLink, useSearchParams } from 'react-router-dom';
import { useSession } from '../context/SessionContext.jsx';
import { portalsFor, designationLabel, rolesLabel } from '../services/roles.js';
import { Avatar } from './ui.jsx';

/**
 * Shared portal layout: a side navigation of sections and a content area.
 * The active section is kept in the URL (?section=...) so it survives a refresh
 * and can be bookmarked or shared between colleagues.
 */
export function usePortalSection(defaultSection) {
  const [params, setParams] = useSearchParams();
  const section = params.get('section') || defaultSection;
  const setSection = (next) => {
    const updated = new URLSearchParams(params);
    updated.set('section', next);
    setParams(updated, { replace: false });
  };
  return [section, setSection];
}

export default function PortalShell({ title, sections, active, onSelect, children, headerExtra }) {
  const { profile, roles } = useSession();
  const portals = portalsFor(roles);
  const designations = (profile?.designations || []).map(designationLabel).filter(Boolean);
  return (
    <main className="portal">
      <aside className="portal__sidebar">
        <div className="portal__identity">
          <Avatar name={profile?.displayName || ''} photoURL={profile?.photoURL || ''} size={48} />
          <div>
            <strong>{profile?.displayName}</strong>
            <span>{designations.length ? designations.join(' · ') : rolesLabel(roles)}</span>
          </div>
        </div>
        {portals.length > 1 && (
          <nav className="portal__switcher" aria-label="Switch portal">
            <span className="portal__switcher-label">Your portals</span>
            {portals.map((portal) => (
              <NavLink key={portal.path} to={portal.path} className={({ isActive }) => (isActive ? 'is-active' : '')}>
                {portal.label}
              </NavLink>
            ))}
          </nav>
        )}
        <nav className="portal__nav" aria-label={`${title} sections`}>
          {sections.map((section) => (
            <button
              key={section.id}
              type="button"
              className={active === section.id ? 'is-active' : ''}
              aria-current={active === section.id ? 'page' : undefined}
              onClick={() => onSelect(section.id)}
            >
              <span>{section.label}</span>
              {section.badge ? <span className="badge">{section.badge}</span> : null}
            </button>
          ))}
        </nav>
      </aside>
      <section className="portal__content">
        <header className="portal__header">
          <div>
            <p className="eyebrow">{title}</p>
            <h1>{(sections.find((section) => section.id === active) || sections[0]).label}</h1>
          </div>
          {headerExtra}
        </header>
        {children}
      </section>
    </main>
  );
}
