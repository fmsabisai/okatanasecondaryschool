import { useEffect } from 'react';

/**
 * Depth while scrolling. Every section with `data-depth` inside `root` gets its place on the screen as
 * CSS variables, and App.css moves the layers of that section with them (see "Depth" there):
 *   data-depth="top"   --gone  pixels already scrolled away, and --mx / --my the mouse, from -1 to 1
 *   data-depth         --pass  1 when the section comes in from below, 0 in the middle, -1 when it leaves
 * Without the variables everything stands still: for people who switched motion off, and for printing.
 */
export default function useParallax(root) {
  useEffect(() => {
    if (!root.current || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const sections = [...root.current.querySelectorAll('[data-depth]')];
    const top = sections.find((section) => section.dataset.depth === 'top');
    const mouse = { x: 0, y: 0, toX: 0, toY: 0 };
    let frame = 0;

    const draw = () => {
      frame = 0;
      const height = window.innerHeight;
      // First read all places, then write, so that the browser measures the page only once.
      const places = sections.map((section) => section.getBoundingClientRect());
      sections.forEach((section, index) => {
        const { top: y, height: size } = places[index];
        if (y > height + 100 || y + size < -100) return;
        if (section === top) section.style.setProperty('--gone', `${Math.min(Math.max(0, window.scrollY), size).toFixed(1)}px`);
        else section.style.setProperty('--pass', Math.max(-1, Math.min(1, (y + size / 2 - height / 2) / ((height + size) / 2))).toFixed(4));
      });
      if (!top || (Math.abs(mouse.toX - mouse.x) < 0.002 && Math.abs(mouse.toY - mouse.y) < 0.002)) return;
      mouse.x += (mouse.toX - mouse.x) * 0.07;
      mouse.y += (mouse.toY - mouse.y) * 0.07;
      top.style.setProperty('--mx', mouse.x.toFixed(4));
      top.style.setProperty('--my', mouse.y.toFixed(4));
      next();
    };
    const next = () => { if (!frame) frame = requestAnimationFrame(draw); };
    const point = (event) => {
      if (event.pointerType !== 'mouse') return;
      const { left, top: y, width, height } = top.getBoundingClientRect();
      mouse.toX = ((event.clientX - left) / width) * 2 - 1;
      mouse.toY = ((event.clientY - y) / height) * 2 - 1;
      next();
    };
    const rest = () => { mouse.toX = 0; mouse.toY = 0; next(); };

    next();
    window.addEventListener('scroll', next, { passive: true });
    window.addEventListener('resize', next);
    top?.addEventListener('pointermove', point);
    top?.addEventListener('pointerleave', rest);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', next);
      window.removeEventListener('resize', next);
      top?.removeEventListener('pointermove', point);
      top?.removeEventListener('pointerleave', rest);
    };
  }, [root]);
}
