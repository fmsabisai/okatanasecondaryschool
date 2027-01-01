import React, { useEffect, useRef, useState } from 'react';
import { asset } from '../../utils/asset.js';

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
/** The moving helper is for devices and connections that can take it; all others see a picture of it. */
function canMove() {
  const line = navigator.connection || {};
  if (calm() || line.saveData || /2g/.test(line.effectiveType || '')) return false;
  try {
    return Boolean(document.createElement('canvas').getContext('webgl2'));
  } catch {
    return false;
  }
}

/** The helper in 3D. `mood` is what it does now, `voice` a ref with how far the mouth is open (0 to 1). */
export default function HelperStage({ mood, voice, view = 'bust', watch = true, className = '' }) {
  const canvas = useRef(null);
  const helper = useRef(null);
  const wanted = useRef(mood);
  const [ready, setReady] = useState(false);
  wanted.current = mood;

  useEffect(() => { helper.current?.mood(mood); }, [mood]);

  useEffect(() => {
    if (!canMove()) return undefined;
    let open = true;
    let stop = () => {};
    const begin = async () => {
      try {
        const { createHelper } = await import('./helper3d.js');
        if (!open) return;
        const made = await createHelper({ url: asset('helper/helper.glb'), canvas: canvas.current, view });
        if (!open) { made.dispose(); return; }
        helper.current = made;
        made.mood(wanted.current);
        const box = canvas.current;
        const fit = () => box.clientWidth && made.size(box.clientWidth, box.clientHeight);
        fit();
        const size = new ResizeObserver(fit);
        size.observe(box);
        // The eyes follow the mouse or the finger.
        const look = (event) => {
          const at = box.getBoundingClientRect();
          made.look((event.clientX - at.left - at.width / 2) / 420, -(event.clientY - at.top - at.height * 0.35) / 420);
        };
        if (watch) window.addEventListener('pointermove', look, { passive: true });
        const visible = () => (document.hidden ? made.stop() : made.start());
        document.addEventListener('visibilitychange', visible);
        made.saving(!voice);
        visible();
        let handle = 0;
        const speak = () => { handle = requestAnimationFrame(speak); made.talk(voice.current || 0); };
        if (voice) speak();
        setReady(true);
        stop = () => {
          cancelAnimationFrame(handle);
          size.disconnect();
          window.removeEventListener('pointermove', look);
          document.removeEventListener('visibilitychange', visible);
          made.dispose();
          helper.current = null;
        };
      } catch (error) {
        console.warn('The moving helper did not start:', error.message);
      }
    };
    // After the page itself, so that it never slows down the website.
    const wait = window.requestIdleCallback ? window.requestIdleCallback(begin, { timeout: 4000 }) : window.setTimeout(begin, 1500);
    return () => {
      open = false;
      (window.cancelIdleCallback || window.clearTimeout)(wait);
      stop();
    };
  }, [view, watch, voice]);

  return (
    <span className={`helper ${ready ? 'is-live' : ''} ${className}`} aria-hidden="true">
      <img src={asset('helper/helper.webp')} alt="" width="320" height="320" decoding="async" />
      <canvas ref={canvas} />
    </span>
  );
}
