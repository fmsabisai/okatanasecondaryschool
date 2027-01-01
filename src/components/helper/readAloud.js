/** Reads the page to the visitor with the voice of the device. */
export const canRead = () => typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;

const SKIP = 'nav, footer, aside, button, select, input, textarea, table, .ticker, .assistant, .hero__controls, [aria-hidden="true"], .sr-only';
function textOf(root) {
  return [...root.querySelectorAll('h1, h2, h3, p, li, dt, dd')]
    .filter((item) => !item.closest(SKIP) && !item.querySelector('p, li, h1, h2, h3') && item.getClientRects().length)
    .map((item) => item.innerText.replace(/\s+/g, ' ').trim())
    .filter((text, index, list) => text && text !== list[index - 1])
    .map((text) => (/[.!?…:]$/.test(text) ? text : `${text}.`))
    .join(' ')
    .slice(0, 7000);
}

/** Starts to read. onEnd is called once, when it is finished or stopped. Returns what stops it. */
export function readAloud(root, onEnd) {
  const speech = window.speechSynthesis;
  speech.cancel();
  // In short pieces: some browsers stop in the middle of a long one.
  const pieces = (textOf(root).match(/[^.!?…:]+[.!?…:]+/g) || []).reduce((list, part) => { const last = list[list.length - 1]; if (last && last.length + part.length < 190) list[list.length - 1] = last + part; else list.push(part); return list; }, []);
  let open = true;
  const end = () => { if (!open) return; open = false; speech.cancel(); onEnd(); };
  const voices = speech.getVoices();
  const voice = ['en-NA', 'en-ZA', 'en-GB', 'en'].map((code) => voices.find((item) => item.lang.replace('_', '-').startsWith(code))).find(Boolean);
  const next = (index) => {
    if (!open) return;
    if (index >= pieces.length) { end(); return; }
    const words = new SpeechSynthesisUtterance(pieces[index]);
    words.lang = voice?.lang || 'en-GB';
    if (voice) words.voice = voice;
    words.rate = 0.96;
    words.onend = () => next(index + 1);
    words.onerror = end;
    speech.speak(words);
  };
  next(0);
  return end;
}
