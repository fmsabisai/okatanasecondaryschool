import { useEffect, useRef, useState } from 'react';

/** When each letter appears, in ms: quick inside a word, slower at the start of one, a breath after a sentence. */
export function typingTimes(text, longest = 9000) {
  const times = [];
  let at = 0;
  let pace = 1;
  for (let index = 0; index < text.length; index += 1) {
    const letter = text[index];
    const before = text[index - 1] || '';
    if (/\s/.test(letter)) pace = 0.65 + Math.random() * 0.75; // every word has its own speed
    let step = (20 + Math.random() * 26) * pace;
    if (/[.!?]/.test(before) && /\s/.test(letter)) step += 260 + Math.random() * 220;
    else if (/[,;:]/.test(before)) step += 110 + Math.random() * 90;
    else if (/\n/.test(letter)) step += 200;
    else if (/\s/.test(before) && Math.random() < 0.07) step += 160; // thinks of the next word
    at += step;
    times.push(at);
  }
  const fast = at > longest ? longest / at : 1;
  return times.map((time) => time * fast);
}

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Types `text` like a person. Returns [what is written so far, is it finished, finish now]. */
export function useTyping(text, { voice, onDone, off = false }) {
  const [count, setCount] = useState(off || calm() ? text.length : 0);
  const done = useRef(onDone);
  done.current = onDone;
  const skip = useRef(false);

  useEffect(() => {
    if (off) return undefined;
    if (calm()) { done.current?.(); return undefined; }
    const times = typingTimes(text);
    const start = performance.now();
    let handle = 0;
    let shown = 0;
    const tick = (now) => {
      while (shown < times.length && (skip.current || times[shown] <= now - start)) shown += 1;
      setCount(shown);
      const letter = text[shown - 1] || '';
      if (voice) voice.current = shown >= text.length ? 0 : /[aeiou]/i.test(letter) ? 0.85 : /[bmp\s.,!?]/i.test(letter) ? 0.04 : 0.38;
      if (shown < text.length) handle = requestAnimationFrame(tick);
      else done.current?.();
    };
    handle = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(handle); if (voice) voice.current = 0; };
  }, [text, off, voice]);

  if (off) return [text, true, () => {}]; // also when it is switched off halfway
  return [text.slice(0, count), count >= text.length, () => { skip.current = true; }];
}
