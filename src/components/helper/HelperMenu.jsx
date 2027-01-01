import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Sign from '../Sign.jsx';

/** What Tate Pasi can do. items: [{ id, icon, label, hint, run }] or null for a line between them. */
export default function HelperMenu({ at, items, onClose }) {
  const box = useRef(null);
  // The finger that opened the menu with a long press still rests on it: lifting it must not choose anything.
  const armed = useRef(false);
  const [place, setPlace] = useState({ left: at.x, top: at.y, visibility: 'hidden' });
  useLayoutEffect(() => {
    const { offsetWidth: wide, offsetHeight: high } = box.current;
    setPlace({ left: Math.max(10, Math.min(at.x, document.documentElement.clientWidth - wide - 10)), top: Math.max(10, Math.min(at.y, window.innerHeight - high - 10)) });
    box.current.querySelector('button').focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    // Not by the same touch that opened the menu.
    const born = performance.now();
    const outside = (event) => { if (performance.now() - born > 350 && !box.current?.contains(event.target)) onClose(); };
    const key = (event) => {
      if (event.key === 'Escape') { event.stopPropagation(); onClose(); }
      const buttons = [...box.current.querySelectorAll('button')];
      const now = buttons.indexOf(document.activeElement);
      const next = { ArrowDown: now + 1, ArrowUp: now - 1, Home: 0, End: buttons.length - 1 }[event.key];
      if (next !== undefined) { event.preventDefault(); buttons[(next + buttons.length) % buttons.length].focus(); }
      if (event.key === 'Tab') onClose();
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', key, true);
    window.addEventListener('blur', onClose);
    return () => { document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', key, true); window.removeEventListener('blur', onClose); };
  }, []);
  return (
    <div ref={box} className="helper-menu" role="menu" aria-label="Tate Pasi" style={place} onContextMenu={(event) => event.preventDefault()} onPointerDown={() => { armed.current = true; }}>
      {items.map((item, index) => (item ? (
        <button key={item.id} type="button" role="menuitem" onClick={(event) => { if (event.detail && !armed.current) return; onClose(); item.run(); }}>
          <Sign icon={item.icon} size={32} tone={item.gold ? 'gold' : 'blue'} />
          <span>{item.label}{item.hint && <small>{item.hint}</small>}</span>
        </button>
      ) : <hr key={`line-${index}`} />))}
    </div>
  );
}
