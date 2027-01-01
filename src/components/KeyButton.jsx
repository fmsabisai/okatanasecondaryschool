import React from 'react';
import { Link } from 'react-router-dom';
import Icon from './Icon.jsx';

// The light on a button follows the pointer.
const follow = (event) => {
  const box = event.currentTarget.getBoundingClientRect();
  event.currentTarget.style.setProperty('--x', `${event.clientX - box.left}px`);
  event.currentTarget.style.setProperty('--y', `${event.clientY - box.top}px`);
};

/** A button with a small shield that turns around like the school crest. `move` is what the icon does on the other side; `paper` is for light pages. */
export default function KeyButton({ icon, label, value, move = 'pop', to, href, main = false, paper = false }) {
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
  const common = { className: `key ${main ? 'key--main' : ''} ${paper ? 'key--paper' : ''}`, onPointerMove: follow };
  if (to) return <Link to={to} {...common}>{inside}</Link>;
  return <a href={href} {...common} {...(/^https/.test(href) ? { target: '_blank', rel: 'noreferrer' } : {})}>{inside}</a>;
}
