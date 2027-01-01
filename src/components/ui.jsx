/**
 * Small shared interface building blocks used across the public site and portals.
 */

import React, { useEffect, useId, useRef } from 'react';
import Sign from './Sign.jsx';

export function Spinner({ label = 'Loading', inline = false }) {
  return (
    <div className={inline ? 'spinner spinner--inline' : 'spinner'} role="status" aria-live="polite">
      <span className="spinner__dot" aria-hidden="true" />
      <span className="spinner__label">{label}…</span>
    </div>
  );
}

export function EmptyState({ title, children, action }) {
  return (
    <div className="empty-state">
      <svg viewBox="0 0 48 48" width="40" height="40" aria-hidden="true">
        <rect x="8" y="10" width="32" height="28" rx="4" fill="none" stroke="currentColor" strokeWidth="2.5" />
        <path d="M14 20h20M14 27h14" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

const ALERT_SIGNS = { info: { icon: 'info', tone: 'blue' }, success: { icon: 'check-circle', tone: 'green' }, warning: { icon: 'warning-circle', tone: 'gold' }, error: { icon: 'warning-circle', tone: 'red' } };

export function Alert({ tone = 'info', children, onDismiss }) {
  if (!children) return null;
  return (
    <div className={`alert alert--${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      <Sign {...ALERT_SIGNS[tone]} size={28} />
      <div className="alert__body">{children}</div>
      {onDismiss && (
        <button type="button" className="alert__close" onClick={onDismiss} aria-label="Dismiss message">
          ×
        </button>
      )}
    </div>
  );
}

const STAT_ICONS = [
  [/teacher(?!.*hub)/i, 'chalkboard-teacher'], [/learner|boarder|girls|boys|gender/i, 'student'], [/parent/i, 'users'], [/hostel staff|room/i, 'bed'], [/approved/i, 'seal-check'], [/grad(e|ing)|mark|waiting|with the principal/i, 'pencil-simple'],
  [/activit|task|assessment|classes/i, 'list-checks'], [/average/i, 'chart-line-up'], [/subject/i, 'book-open-text'], [/message/i, 'chats-circle'], [/term\b/i, 'calendar-dots'], [/leave|late|absent|excused/i, 'clock'], [/attendance/i, 'check-circle'], [/incident/i, 'warning-circle'], [/teacher/i, 'chalkboard-teacher']
];

export function StatCard({ label, value, hint, tone = 'default' }) {
  return (
    <div className={`stat-card stat-card--${tone}`}>
      <Sign icon={(STAT_ICONS.find(([rule]) => rule.test(label)) || [0, 'chart-line-up'])[1]} size={42} tone={tone === 'warn' ? 'gold' : 'blue'} />
      <span>
        <span className="stat-card__label">{label}</span>
        <strong className="stat-card__value">{value}</strong>
      </span>
      {hint && <span className="stat-card__hint">{hint}</span>}
    </div>
  );
}

export function Tabs({ tabs, active, onChange, label = 'Sections' }) {
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={active === tab.id}
          className={`tabs__tab ${active === tab.id ? 'is-active' : ''}`}
          onClick={() => onChange(tab.id)}
        >
          {tab.label}
          {tab.badge ? <span className="badge">{tab.badge}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function Field({ label, hint, error, children, className = '' }) {
  const id = useId();
  const child = React.Children.only(children);
  return (
    <div className={`field ${error ? 'field--error' : ''} ${className}`}>
      <label htmlFor={id}>{label}</label>
      {React.cloneElement(child, { id, 'aria-invalid': Boolean(error), 'aria-describedby': hint || error ? `${id}-hint` : undefined })}
      {(hint || error) && (
        <span id={`${id}-hint`} className="field__hint">
          {error || hint}
        </span>
      )}
    </div>
  );
}

export function Modal({ title, open, onClose, children, wide = false, bare = '' }) {
  const dialogRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const previouslyFocused = document.activeElement;
    const handleKey = (event) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKey);
    document.body.classList.add('no-scroll');
    window.setTimeout(() => {
      const focusable = dialogRef.current && dialogRef.current.querySelector('input, select, textarea, button');
      if (focusable) focusable.focus();
    }, 20);
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.body.classList.remove('no-scroll');
      if (previouslyFocused && previouslyFocused.focus) previouslyFocused.focus();
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'modal--wide' : ''} ${bare}`} role="dialog" aria-modal="true" aria-label={title} ref={dialogRef}>
        {!bare && <header className="modal__header">
          <h2>{title}</h2>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>}
        {bare ? children : <div className="modal__body">{children}</div>}
      </div>
    </div>
  );
}

export function Avatar({ name = '', photoURL = '', size = 44 }) {
  // A picture that does not load leaves the initials, not a broken image.
  const [broken, setBroken] = React.useState('');
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');
  if (photoURL && photoURL !== broken) {
    return <img className="avatar" src={photoURL} alt="" width={size} height={size} loading="lazy" style={{ width: size, height: size }} onError={() => setBroken(photoURL)} />;
  }
  return (
    <span className="avatar avatar--initials" style={{ width: size, height: size, fontSize: size * 0.38 }} aria-hidden="true">
      {initials || '?'}
    </span>
  );
}

export function ProgressBar({ value }) {
  if (value === null || value === undefined) return null;
  return (
    <div className="progress" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
      <span style={{ width: `${value}%` }} />
    </div>
  );
}

export function SymbolPill({ symbol, percentage }) {
  const tone =
    percentage === null || percentage === undefined
      ? 'muted'
      : percentage >= 70
        ? 'strong'
        : percentage >= 50
          ? 'ok'
          : percentage >= 40
            ? 'warn'
            : 'weak';
  return <span className={`symbol-pill symbol-pill--${tone}`}>{symbol || '—'}</span>;
}

export function ConfirmButton({ children, confirmText = 'Are you sure?', onConfirm, className = 'button button--ghost', disabled }) {
  const [asking, setAsking] = React.useState(false);
  if (asking) {
    return (
      <span className="confirm-inline">
        <span>{confirmText}</span>
        <button
          type="button"
          className="button button--danger button--small"
          onClick={() => {
            setAsking(false);
            onConfirm();
          }}
        >
          Yes
        </button>
        <button type="button" className="button button--ghost button--small" onClick={() => setAsking(false)}>
          No
        </button>
      </span>
    );
  }
  return (
    <button type="button" className={className} onClick={() => setAsking(true)} disabled={disabled}>
      {children}
    </button>
  );
}
