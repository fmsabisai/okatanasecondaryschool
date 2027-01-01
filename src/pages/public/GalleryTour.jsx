import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { asset } from '../../utils/asset.js';
import MediaView from '../../components/MediaView.jsx';
import { lms } from '../../services/lmsService.js';
import LiveFeed from '../../components/LiveFeed.jsx';
import { EmptyState, Spinner } from '../../components/ui.jsx';

export const GALLERY_CATEGORIES = ['Campus', 'Classrooms', 'Laboratories', 'Hostel', 'Sports', 'STEM', 'Culture', 'Events', 'Administration'];

/** Where the satellite view of the campus can be opened in Google Earth. */
const GOOGLE_EARTH_URL =
  'https://earth.google.com/web/@-17.74198609,15.71320899,1101.95410013a,212.44334937d,35y,0h,0t,0r/data=CgRCAggBOgMKATBCAggASg0I____________ARAA';

/**
 * Stops on the campus map. `x` and `y` are percentages of the satellite image
 * (public/campus-map.jpg), placed next to the building labels the school added.
 * Each stop shows the gallery photographs whose category matches, so the tour
 * fills itself as the school uploads media.
 */
const HOTSPOTS = [
  {
    id: 'gate',
    label: 'School gate',
    category: 'Campus',
    x: 21.7,
    y: 48.4,
    text: 'The main entrance on the western side of the campus. Visitors report to the staff office first.'
  },
  {
    id: 'staff',
    label: 'Staff offices',
    category: 'Administration',
    x: 45.3,
    y: 32.8,
    text: 'The two staff office blocks in the centre of the campus. For admissions and enquiries call 065 221 310 or email info@okatanass.com.'
  },
  {
    id: 'classrooms',
    label: 'Classroom blocks',
    category: 'Classrooms',
    x: 47.8,
    y: 72.4,
    text: 'Classroom blocks surround the courtyard. Grades 8 to 11 and AS level learners attend their lessons here.'
  },
  {
    id: 'computer-lab',
    label: 'Computer lab',
    category: 'Laboratories',
    x: 42,
    y: 12.5,
    text: 'The computer lab is in the northern block, next to the toilets.'
  },
  {
    id: 'chemistry-library',
    label: 'Chemistry lab & library',
    category: 'Laboratories',
    x: 64.4,
    y: 79,
    text: 'The block in the south-east corner holds the chemistry laboratory for practical work and the school library.'
  },
  {
    id: 'garden',
    label: 'School garden',
    category: 'Campus',
    x: 73,
    y: 64.4,
    text: 'The school garden lies on the eastern side of the campus, beside the classroom blocks.'
  }
];

function Lightbox({ items, index, onClose, onMove }) {
  useEffect(() => {
    const handleKey = (event) => {
      if (event.key === 'Escape') onClose();
      if (event.key === 'ArrowRight') onMove(1);
      if (event.key === 'ArrowLeft') onMove(-1);
    };
    document.addEventListener('keydown', handleKey);
    document.body.classList.add('no-scroll');
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.body.classList.remove('no-scroll');
    };
  }, [onClose, onMove]);

  const item = items[index];
  if (!item) return null;
  return (
    <div className="lightbox" role="dialog" aria-modal="true" aria-label={item.title || 'Photo'} onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <button type="button" className="lightbox__close" onClick={onClose} aria-label="Close">
        ×
      </button>
      <button type="button" className="lightbox__nav lightbox__nav--prev" onClick={() => onMove(-1)} aria-label="Previous">
        ‹
      </button>
      <figure>
        <MediaView url={item.url} type={item.type} title={item.title || ''} className="lightbox__media" />
        <figcaption>
          {item.title && <strong>{item.title}</strong>} {item.caption}
          <span className="lightbox__count">
            {index + 1} / {items.length}
          </span>
        </figcaption>
      </figure>
      <button type="button" className="lightbox__nav lightbox__nav--next" onClick={() => onMove(1)} aria-label="Next">
        ›
      </button>
    </div>
  );
}

function CampusMap({ activeId, onSelect }) {
  return (
    <div className="campus-map">
      <img
        className="campus-map__image"
        src={asset('campus-map.jpg')}
        width="1275"
        height="713"
        alt="Satellite view of the Okatana Secondary School campus with its buildings labelled"
        loading="lazy"
        decoding="async"
      />
      {HOTSPOTS.map((spot, position) => (
        <button
          key={spot.id}
          type="button"
          className={`hotspot ${activeId === spot.id ? 'is-active' : ''}`}
          style={{ left: `${spot.x}%`, top: `${spot.y}%` }}
          aria-label={`${position + 1}. ${spot.label}`}
          aria-pressed={activeId === spot.id}
          title={spot.label}
          onClick={() => onSelect(spot.id)}
        >
          <span className="hotspot__pulse" aria-hidden="true" />
          <span className="hotspot__dot" aria-hidden="true">
            {position + 1}
          </span>
        </button>
      ))}
    </div>
  );
}

export default function GalleryTour() {
  const [items, setItems] = useState(null);
  const [category, setCategory] = useState('All');
  const [lightboxIndex, setLightboxIndex] = useState(null);
  const [activeSpot, setActiveSpot] = useState(HOTSPOTS[0].id);
  const [visibleCount, setVisibleCount] = useState(24);

  useEffect(() => lms.subscribeGallery(setItems, () => setItems([])), []);

  const categories = useMemo(() => {
    const used = new Set((items || []).map((item) => item.category));
    return ['All', ...GALLERY_CATEGORIES.filter((name) => used.has(name))];
  }, [items]);

  const filtered = useMemo(() => (items || []).filter((item) => category === 'All' || item.category === category), [items, category]);
  const spot = HOTSPOTS.find((item) => item.id === activeSpot);
  const spotMedia = (items || []).filter((item) => item.category === spot.category).slice(0, 4);

  const moveLightbox = useCallback(
    (step) => setLightboxIndex((current) => (current === null ? null : (current + step + filtered.length) % filtered.length)),
    [filtered.length]
  );
  const closeLightbox = useCallback(() => setLightboxIndex(null), []);

  return (
    <main className="page">
      <header className="page-hero">
        <p className="eyebrow">Media</p>
        <h1>Gallery &amp; campus tour</h1>
        <p className="lede">Explore Okatana from above: tap a numbered marker on the satellite map of the campus, browse photographs and follow live event updates.</p>
      </header>

      <section className="container section tour">
        <div className="tour__map">
          <CampusMap activeId={activeSpot} onSelect={setActiveSpot} />
          <p className="muted small campus-map__credit">
            Satellite imagery © Google Earth; building labels added by the school.{' '}
            <a href={GOOGLE_EARTH_URL} target="_blank" rel="noopener noreferrer">
              Open in Google Earth
            </a>
          </p>
        </div>
        <aside className="tour__panel" aria-live="polite">
          <p className="eyebrow">Campus tour</p>
          <h2>{spot.label}</h2>
          <p>{spot.text}</p>
          {spotMedia.length > 0 ? (
            <div className="tour__thumbs">
              {spotMedia.map((media) => (
                <MediaView key={media.id} url={media.url} type={media.type} title={media.title || spot.label} mode="thumb" />
              ))}
            </div>
          ) : (
            <p className="muted small">Photographs of this area will appear here when the school adds them to the gallery.</p>
          )}
          <div className="tour__stops">
            {HOTSPOTS.map((item, position) => (
              <button key={item.id} type="button" className={`chip ${item.id === activeSpot ? 'is-active' : ''}`} onClick={() => setActiveSpot(item.id)}>
                {position + 1}. {item.label}
              </button>
            ))}
          </div>
        </aside>
      </section>

      <section className="section section--tint">
        <div className="container">
          <div className="section-head">
            <h2 className="section-title">Photo &amp; video gallery</h2>
          </div>
          {categories.length > 1 && (
            <div className="chip-row" role="group" aria-label="Filter gallery">
              {categories.map((name) => (
                <button
                  key={name}
                  type="button"
                  className={`chip ${category === name ? 'is-active' : ''}`}
                  onClick={() => {
                    setCategory(name);
                    setVisibleCount(24);
                  }}
                >
                  {name}
                </button>
              ))}
            </div>
          )}
          {items === null ? (
            <Spinner label="Loading gallery" />
          ) : filtered.length === 0 ? (
            <EmptyState title="The gallery is empty">Photographs and videos added by the school will appear here.</EmptyState>
          ) : (
            <>
              <div className="masonry">
                {filtered.slice(0, visibleCount).map((item, position) => (
                  <button key={item.id} type="button" className="masonry__item" onClick={() => setLightboxIndex(position)} aria-label={`Open ${item.title || 'photo'}`}>
                    <MediaView url={item.url} type={item.type} title={item.title || ''} mode="thumb" />
                    {item.title && <span className="masonry__caption">{item.title}</span>}
                  </button>
                ))}
              </div>
              {visibleCount < filtered.length && (
                <div className="center">
                  <button type="button" className="button button--ghost" onClick={() => setVisibleCount((count) => count + 24)}>
                    Show more
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </section>

      <section className="container section" id="live">
        <h2 className="section-title">Live updates</h2>
        <LiveFeed maxItems={20} />
      </section>

      {lightboxIndex !== null && <Lightbox items={filtered} index={lightboxIndex} onClose={closeLightbox} onMove={moveLightbox} />}
    </main>
  );
}
