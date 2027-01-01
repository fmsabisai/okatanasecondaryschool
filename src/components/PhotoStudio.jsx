import React, { useCallback, useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';

const WIDE = 480;
const HIGH = 514;
const LARGE = 640;
const BUDGET = 130000; // characters of a data address

/** What a photo needs to look like the others. Shown before somebody takes one. */
export const PHOTO_RULES = [
  ['Head and shoulders', 'from the front, looking into the camera, with a little space above the hair'],
  ['Plain, light wall', 'white or light grey, without furniture, windows or other people'],
  ['Good light on the face', 'daylight from the front, no strong shadow and no flash in the glasses'],
  ['School jacket or neat clothes', 'no cap and no sunglasses; head coverings worn for faith are welcome'],
  ['Upright and sharp', 'at least 600 × 800 pixels, JPG, PNG or WebP. A photo from a phone is large enough'],
  ['Of this year', 'and the person knows that it is for the public website']
];

const clamp = (value, low, high) => Math.min(Math.max(value, low), Math.max(low, high));

function readPhoto(file) {
  return new Promise((resolve, reject) => {
    if (/heic|heif/i.test(`${file.type} ${file.name}`)) return reject(new Error('This is a HEIC photo of an iPhone, which browsers cannot show. Send it to yourself by email or WhatsApp first, then it is a JPG.'));
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return reject(new Error('Use a JPG, PNG or WebP photo.'));
    if (file.size > 25 * 1024 * 1024) return reject(new Error('This file is larger than 25 MB. Use a smaller photo.'));
    const address = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => resolve({ image, address });
    image.onerror = () => { URL.revokeObjectURL(address); reject(new Error('This photo could not be read. Try another one.')); };
    image.src = address;
  });
}

/** The part of the photo inside the frame, in pixels of the photo. */
function partOf(image, view) {
  const widest = Math.min(image.naturalWidth, (image.naturalHeight * WIDE) / HIGH);
  const width = widest / view.zoom;
  const height = (width * HIGH) / WIDE;
  return { width, height, left: clamp(view.x * image.naturalWidth - width / 2, 0, image.naturalWidth - width), top: clamp(view.y * image.naturalHeight - height / 2, 0, image.naturalHeight - height) };
}

function paint(canvas, image, part, width, height) {
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.fillStyle = '#f1efee';
  context.fillRect(0, 0, width, height);
  context.drawImage(image, part.left, part.top, part.width, part.height, 0, 0, width, height);
  return context;
}

function address(canvas) {
  for (const quality of [0.84, 0.76, 0.68, 0.58, 0.48]) {
    let text = canvas.toDataURL('image/webp', quality);
    if (!text.startsWith('data:image/webp')) text = canvas.toDataURL('image/jpeg', quality);
    if (text.length <= BUDGET) return text;
  }
  return canvas.toDataURL('image/jpeg', 0.4);
}

/** Looks at the cut photo: is it large, sharp and bright enough, and is the wall plain? */
function look(context, part) {
  const { data } = context.getImageData(0, 0, WIDE, HIGH);
  const grey = new Float32Array(WIDE * HIGH);
  for (let index = 0; index < grey.length; index += 1) grey[index] = 0.299 * data[index * 4] + 0.587 * data[index * 4 + 1] + 0.114 * data[index * 4 + 2];
  const wall = [];
  for (let y = 6; y < HIGH * 0.3; y += 4) for (let x = 6; x < WIDE * 0.13; x += 4) wall.push(grey[y * WIDE + x], grey[y * WIDE + WIDE - 1 - x]);
  const mean = wall.reduce((sum, value) => sum + value, 0) / wall.length;
  const spread = Math.sqrt(wall.reduce((sum, value) => sum + (value - mean) ** 2, 0) / wall.length);
  let edges = 0;
  let count = 0;
  for (let y = Math.round(HIGH * 0.15); y < HIGH * 0.75; y += 1) {
    for (let x = Math.round(WIDE * 0.28); x < WIDE * 0.72; x += 1) {
      const at = y * WIDE + x;
      edges += (4 * grey[at] - grey[at - 1] - grey[at + 1] - grey[at - WIDE] - grey[at + WIDE]) ** 2;
      count += 1;
    }
  }
  const sorted = Array.from(grey.filter((_, index) => index % 37 === 0)).sort((a, b) => a - b);
  const bright = sorted[Math.floor(sorted.length * 0.85)];
  const pixels = Math.round(part.width);
  return [
    pixels >= 460 ? [true, 'Large enough'] : [false, pixels >= 300 ? 'A little small: it may look soft. A larger photo is better.' : 'Too small: it will look blurred. Use the original photo, not a picture from WhatsApp or Facebook.'],
    edges / count > 42 ? [true, 'Sharp'] : [false, 'Looks blurred. Hold the phone still and tap on the face before you take it.'],
    bright > 150 ? [true, 'Bright enough'] : [false, 'Dark. Take it near a window or outside in the shade.'],
    mean > 165 && spread < 34 ? [true, 'Plain, light wall'] : [false, 'The wall is dark or busy. The other photos have a plain, light wall.']
  ];
}

/** Choose a photo, move it under the shield, and see at once whether it fits. onChange gets { photo, large } */
export default function PhotoStudio({ name = '', photo = '', onChange }) {
  const [source, setSource] = useState(null);
  const [view, setView] = useState({ zoom: 1, x: 0.5, y: 0.5 });
  const [checks, setChecks] = useState([]);
  const [problem, setProblem] = useState('');
  const [over, setOver] = useState(false);
  const canvas = useRef(null);
  const drag = useRef(null);
  const input = useRef(null);
  const latest = useRef(onChange);
  latest.current = onChange;

  useEffect(() => () => { if (source) URL.revokeObjectURL(source.address); }, [source]);

  const take = async (file) => {
    if (!file) return;
    setProblem('');
    try {
      const next = await readPhoto(file);
      // Of a tall photo the upper part, where the face is.
      const tall = next.image.naturalHeight / next.image.naturalWidth;
      setView({ zoom: 1, x: 0.5, y: tall > 1.1 ? 0.5 / tall + 0.11 : 0.5 });
      setSource(next);
    } catch (error) {
      setProblem(error.message);
    }
  };

  useEffect(() => {
    if (!source || !canvas.current) return undefined;
    const part = partOf(source.image, view);
    const context = paint(canvas.current, source.image, part, WIDE, HIGH);
    const later = setTimeout(() => {
      setChecks(look(context, part));
      // The large portrait goes on below the frame, as far as the photo does.
      const height = Math.min(part.width * 1.5, source.image.naturalHeight - part.top);
      const big = document.createElement('canvas');
      paint(big, source.image, { ...part, height }, LARGE, Math.round((LARGE * height) / part.width));
      const small = document.createElement('canvas');
      paint(small, source.image, part, WIDE, HIGH);
      latest.current({ photo: address(small), large: address(big) });
    }, 260);
    return () => clearTimeout(later);
  }, [source, view]);

  const move = useCallback((dx, dy) => {
    setView((now) => {
      const part = partOf(source.image, now);
      const { naturalWidth: wide, naturalHeight: high } = source.image;
      return { ...now, x: clamp(part.left + part.width / 2 - dx * part.width, part.width / 2, wide - part.width / 2) / wide, y: clamp(part.top + part.height / 2 - dy * part.height, part.height / 2, high - part.height / 2) / high };
    });
  }, [source]);
  const zoom = (by) => setView((now) => ({ ...now, zoom: clamp(now.zoom * by, 1, 5) }));
  const keys = { ArrowLeft: [0.02, 0], ArrowRight: [-0.02, 0], ArrowUp: [0, 0.02], ArrowDown: [0, -0.02] };

  return (
    <div className="photo-studio">
      <div
        className={`photo-studio__frame ${source ? 'is-live' : ''} ${over ? 'is-over' : ''}`}
        onDragOver={(event) => { event.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => { event.preventDefault(); setOver(false); take(event.dataTransfer.files[0]); }}
      >
        {source ? (
          <canvas
            ref={canvas}
            tabIndex={0}
            role="img"
            aria-label={`Photo of ${name || 'the new person'}. Move it with the arrow keys, plus and minus change the size.`}
            onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); drag.current = [event.clientX, event.clientY]; }}
            onPointerMove={(event) => {
              if (!drag.current) return;
              const box = event.currentTarget.getBoundingClientRect();
              move((event.clientX - drag.current[0]) / box.width, (event.clientY - drag.current[1]) / box.height);
              drag.current = [event.clientX, event.clientY];
            }}
            onPointerUp={() => { drag.current = null; }}
            onPointerCancel={() => { drag.current = null; }}
            onKeyDown={(event) => {
              if (keys[event.key]) { event.preventDefault(); move(...keys[event.key]); }
              if (event.key === '+' || event.key === '=') zoom(1.08);
              if (event.key === '-') zoom(1 / 1.08);
            }}
          />
        ) : photo ? (
          <img src={photo} alt={`Photo of ${name}`} />
        ) : (
          <button type="button" className="photo-studio__empty" onClick={() => input.current.click()}>
            <Icon name="camera" size={44} />
            <strong>Choose a photo</strong>
            <span>or drop it here</span>
          </button>
        )}
        {(source || !photo) && (
          <svg className="photo-studio__guide" viewBox="0 0 480 514" aria-hidden="true">
            <path className="photo-studio__outside" fillRule="evenodd" d="M0 0H480V514H0ZM0 0V388C0 447 62 465 134 486C182 499 216 506 240 514C264 506 298 499 346 486C418 465 480 447 480 388V0Z" />
            <path className="photo-studio__rim" d="M0 388C0 447 62 465 134 486C182 499 216 506 240 514C264 506 298 499 346 486C418 465 480 447 480 388" />
            <ellipse cx="240" cy="212" rx="118" ry="172" />
          </svg>
        )}
      </div>

      <div className="photo-studio__side">
        <div className="button-row">
          <button type="button" className={`button button--small ${photo || source ? 'button--ghost' : ''}`} onClick={() => input.current.click()}>
            <Icon name="upload-simple" size={18} />{photo || source ? 'Another photo' : 'Choose a photo'}
          </button>
          {(photo || source) && <button type="button" className="button button--ghost button--small" onClick={() => { setSource(null); setChecks([]); onChange({ photo: '', large: '' }); }}>No photo</button>}
        </div>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(event) => { take(event.target.files[0]); event.target.value = ''; }} />
        {problem && <p className="photo-studio__problem" role="alert">{problem}</p>}
        {source && (
          <>
            <label className="photo-studio__zoom">
              <span>Size</span>
              <input type="range" min="1" max="4" step="0.01" value={view.zoom} onChange={(event) => setView({ ...view, zoom: Number(event.target.value) })} />
            </label>
            <p className="muted small">Drag the photo until the face fills the dotted line.</p>
            <ul className="photo-studio__checks" aria-live="polite">
              {checks.map(([good, text]) => (
                <li key={text} className={good ? 'is-good' : 'is-weak'}><Icon name={good ? 'check-circle' : 'warning-circle'} size={22} />{text}</li>
              ))}
            </ul>
          </>
        )}
        <details className="photo-studio__rules" open={!source && !photo}>
          <summary>What the photo needs</summary>
          <ul>
            {PHOTO_RULES.map(([title, text]) => (
              <li key={title}><strong>{title}</strong>, {text}</li>
            ))}
          </ul>
        </details>
      </div>
    </div>
  );
}
