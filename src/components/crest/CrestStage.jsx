import React, { useEffect, useRef, useState } from 'react';
import { asset } from '../../utils/asset.js';
import { canMove } from '../../utils/canMove.js';

/**
 * The school crest on the home page. It stays while the slides change: large on the slides that ask
 * for it, small in the corner over the photographs. With a className it stands anywhere else. A picture is shown until the 3D crest is ready.
 */
export default function CrestStage({ large, className = '', turnOn }) {
  const canvas = useRef(null);
  const crest = useRef(null);
  const [ready, setReady] = useState(false);

  // Turns once when this value changes, for example with every new person on a staff card.
  useEffect(() => { crest.current?.turn(); }, [turnOn]);

  useEffect(() => {
    if (!canMove()) return undefined;
    let open = true;
    let stop = () => {};
    const begin = async () => {
      try {
        const { createCrest } = await import('./crest3d.js');
        if (!open) return;
        const box = canvas.current;
        const made = await createCrest({ url: asset('crest/crest.glb'), shadow: asset('crest/shadow.webp'), canvas: box });
        if (!open) { made.dispose(); return; }
        crest.current = made;
        const fit = () => box.clientWidth && made.size(box.clientWidth, box.clientHeight);
        fit();
        const size = new ResizeObserver(fit);
        size.observe(box);
        const look = (event) => made.look((event.clientX / window.innerWidth) * 2 - 1, (event.clientY / window.innerHeight) * 2 - 1);
        window.addEventListener('pointermove', look, { passive: true });
        // It rests when nobody can see it.
        let seen = true;
        const rest = () => (seen && !document.hidden ? made.start() : made.stop());
        const sight = new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; rest(); });
        sight.observe(box);
        document.addEventListener('visibilitychange', rest);
        rest();
        setReady(true);
        stop = () => {
          size.disconnect();
          sight.disconnect();
          window.removeEventListener('pointermove', look);
          document.removeEventListener('visibilitychange', rest);
          made.dispose();
          crest.current = null;
        };
      } catch (error) {
        console.warn('The 3D crest did not start:', error.message);
      }
    };
    const wait = window.requestIdleCallback ? window.requestIdleCallback(begin, { timeout: 2500 }) : window.setTimeout(begin, 800);
    return () => {
      open = false;
      (window.cancelIdleCallback || window.clearTimeout)(wait);
      stop();
    };
  }, []);

  return (
    <div
      className={`${className || `hero-crest ${large ? '' : 'is-small'}`} ${ready ? 'is-live' : ''}`}
      role="img"
      aria-label="Crest of Okatana Secondary School: a learner who writes, an open Bible and the words Striving Towards Success"
      onPointerEnter={() => crest.current?.near(true)}
      onPointerLeave={() => crest.current?.near(false)}
      onClick={() => crest.current?.turn()}
    >
      <img src={asset('crest/crest.webp')} alt="" width="900" height="1000" decoding="async" />
      <canvas ref={canvas} aria-hidden="true" />
    </div>
  );
}
