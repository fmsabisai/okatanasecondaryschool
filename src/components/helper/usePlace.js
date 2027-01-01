import { useCallback, useEffect, useRef, useState } from 'react';

const KEEP = 'tate-pasi-place';
const EDGE = 8;
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const keep = (value) => { try { localStorage.setItem(KEEP, JSON.stringify(value)); } catch { /* private window */ } };
const clamp = (value, low, high) => Math.min(Math.max(value, low), Math.max(low, high));

/**
 * Where Tate Pasi stands. He can be dragged anywhere, and runs home to his corner when somebody
 * asks him something, unless he is pinned. The place is kept as a part of the window, so that it
 * still fits when the window or the phone turns.
 * box: a ref to the element at his corner; it never moves, only what is inside it.
 */
export function usePlace(box) {
  const [place, setPlace] = useState(() => { try { const kept = JSON.parse(localStorage.getItem(KEEP)); return { x: kept?.pinned ? kept.x : null, y: kept?.pinned ? kept.y : null, pinned: Boolean(kept?.pinned), small: Boolean(kept?.small) }; } catch { return { x: null, y: null, pinned: false, small: false }; } });
  const [shift, showShift] = useState({ x: 0, y: 0 });
  const where = useRef(shift);
  const setShift = (next) => { where.current = next; showShift(next); };
  const [dragging, setDragging] = useState(false);
  const drag = useRef(null);
  const moved = useRef(false);
  const latest = useRef(place);
  latest.current = place;

  const home = () => { const at = box.current.getBoundingClientRect(); return { left: at.left, top: at.top, width: at.width, height: at.height }; };
  const fit = useCallback(() => {
    const { x, y } = latest.current;
    if (!box.current || x === null) { setShift({ x: 0, y: 0 }); return; }
    const at = home();
    const left = clamp(x * document.documentElement.clientWidth - at.width / 2, EDGE, document.documentElement.clientWidth - at.width - EDGE);
    const top = clamp(y * window.innerHeight - at.height / 2, EDGE, window.innerHeight - at.height - EDGE);
    setShift({ x: left - at.left, y: top - at.top });
  }, []);
  useEffect(() => { if (!dragging) fit(); }, [place.x, place.y, place.small, dragging]);
  useEffect(() => { window.addEventListener('resize', fit); return () => window.removeEventListener('resize', fit); }, []);

  const change = (values) => { const next = { ...latest.current, ...values }; latest.current = next; setPlace(next); keep(next); };
  const moveTo = (left, top) => { const at = home(); change({ x: (left + at.width / 2) / document.documentElement.clientWidth, y: (top + at.height / 2) / window.innerHeight }); fit(); };

  const handlers = {
    onPointerDown: (event) => {
      if (event.button !== 0) return;
      moved.current = false;
      // A quick mouse would leave him behind otherwise.
      try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* the finger is gone already */ }
      drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, from: where.current };
    },
    onPointerMove: (event) => {
      const start = drag.current;
      if (!start || start.id !== event.pointerId) return;
      const by = { x: event.clientX - start.x, y: event.clientY - start.y };
      if (!moved.current && Math.hypot(by.x, by.y) < 7) return;
      if (!moved.current) { moved.current = true; setDragging(true); }
      const at = home();
      setShift({ x: clamp(start.from.x + by.x, EDGE - at.left, document.documentElement.clientWidth - at.width - EDGE - at.left), y: clamp(start.from.y + by.y, EDGE - at.top, window.innerHeight - at.height - EDGE - at.top) });
    },
    onPointerUp: () => {
      drag.current = null;
      if (!moved.current) return;
      setDragging(false);
      const at = home();
      moveTo(at.left + where.current.x, at.top + where.current.y);
    },
    onPointerCancel: () => { drag.current = null; if (moved.current) { setDragging(false); fit(); } },
    // The same with the keyboard: Alt and an arrow.
    onKeyDown: (event) => {
      const step = event.altKey && { ArrowLeft: [-32, 0], ArrowRight: [32, 0], ArrowUp: [0, -32], ArrowDown: [0, 32] }[event.key];
      if (!step) return;
      event.preventDefault();
      const at = home();
      moveTo(clamp(at.left + where.current.x + step[0], EDGE, document.documentElement.clientWidth - at.width - EDGE), clamp(at.top + where.current.y + step[1], EDGE, window.innerHeight - at.height - EDGE));
    }
  };

  return {
    handlers,
    shift,
    dragging,
    away: place.x !== null,
    pinned: place.pinned,
    small: place.small,
    /** True for the click that ends a drag. */
    wasDragged: () => { const was = moved.current; moved.current = false; return was; },
    pin: (pinned) => {
      if (pinned && latest.current.x === null) { const at = home(); change({ pinned, x: (at.left + at.width / 2) / document.documentElement.clientWidth, y: (at.top + at.height / 2) / window.innerHeight }); } else change({ pinned });
    },
    resize: () => change({ small: !latest.current.small }),
    /** Runs to the corner; says how long that takes. */
    goHome: () => { const far = latest.current.x !== null; change({ x: null, y: null, pinned: false }); return far && !calm() ? 430 : 0; }
  };
}
