import React, { useEffect, useState } from 'react';
import MediaView from '../../components/MediaView.jsx';
import { getEntriesByCategory } from '../../services/ragService.js';
import { lms } from '../../services/lmsService.js';
import { Spinner, Tabs } from '../../components/ui.jsx';

const GROUPS = [
  { id: 'sports', label: 'Sports', blurb: 'Teams, training and inter-school competition.' },
  { id: 'stem', label: 'STEM', blurb: 'Science, technology, engineering and mathematics clubs and competitions.' },
  { id: 'culture', label: 'Debate & culture', blurb: 'Debate, public speaking, choir, drama and cultural clubs.' }
];

const ICONS = {
  sports: (
    <svg viewBox="0 0 48 48" width="44" height="44" aria-hidden="true">
      <circle cx="24" cy="24" r="17" fill="none" stroke="currentColor" strokeWidth="3" />
      <path d="M24 7v34M7 24h34M12 12c8 6 16 6 24 0M12 36c8-6 16-6 24 0" fill="none" stroke="currentColor" strokeWidth="2.5" />
    </svg>
  ),
  stem: (
    <svg viewBox="0 0 48 48" width="44" height="44" aria-hidden="true">
      <path d="M19 6h10M21 6v12L10 38a3 3 0 0 0 2.6 4.5h22.8A3 3 0 0 0 38 38L27 18V6" fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" />
      <path d="M15 30h18" stroke="currentColor" strokeWidth="3" />
    </svg>
  ),
  culture: (
    <svg viewBox="0 0 48 48" width="44" height="44" aria-hidden="true">
      <path d="M8 10h22v16H18l-8 7v-7H8z" fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" />
      <path d="M34 18h6v14h-2v6l-7-6h-9v-2" fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" />
    </svg>
  )
};

export default function ExtraCurricular() {
  const [entries, setEntries] = useState(null);
  const [active, setActive] = useState('sports');
  const [photos, setPhotos] = useState([]);

  useEffect(() => {
    let alive = true;
    Promise.all(GROUPS.map((group) => getEntriesByCategory(group.id)))
      .then((results) => {
        if (!alive) return;
        const grouped = {};
        GROUPS.forEach((group, index) => {
          grouped[group.id] = results[index];
        });
        setEntries(grouped);
      })
      .catch(() => alive && setEntries({ sports: [], stem: [], culture: [] }));
    return () => {
      alive = false;
    };
  }, []);

  useEffect(
    () =>
      lms.subscribeGallery(
        (items) => setPhotos(items.filter((item) => ['sports', 'stem', 'culture', 'events'].includes(String(item.category).toLowerCase()))),
        () => setPhotos([])
      ),
    []
  );

  const group = GROUPS.find((item) => item.id === active);
  const groupEntries = entries ? entries[active] : [];
  const groupPhotos = photos.filter((photo) => String(photo.category).toLowerCase() === active || String(photo.category).toLowerCase() === 'events');

  return (
    <main className="page">
      <header className="page-hero">
        <p className="eyebrow">Beyond the classroom</p>
        <h1>Extra-curricular activities</h1>
        <p className="lede">Sport, STEM and debate build the teamwork, commitment and confidence that our values stand for.</p>
      </header>

      <section className="container section">
        <Tabs
          tabs={GROUPS.map((item) => ({ id: item.id, label: item.label, badge: entries && entries[item.id].length ? entries[item.id].length : null }))}
          active={active}
          onChange={setActive}
          label="Activity groups"
        />

        <div className="activity-intro">
          <span className="activity-intro__icon">{ICONS[active]}</span>
          <div>
            <h2>{group.label}</h2>
            <p className="muted">{group.blurb}</p>
          </div>
        </div>

        {entries === null ? (
          <Spinner label="Loading activities" />
        ) : groupEntries.length ? (
          <div className="card-grid">
            {groupEntries.map((entry) => (
              <article key={entry.id} className="card">
                <h3>{entry.title}</h3>
                {String(entry.content)
                  .split(/\n{2,}/)
                  .map((paragraph, index) => (
                    <p key={index}>{paragraph}</p>
                  ))}
              </article>
            ))}
          </div>
        ) : (
          <p className="muted">
            The school is preparing the {group.label.toLowerCase()} programme for this page. To ask about joining a team or club, contact the
            school office on 065 221 310 or info@okatanass.com.
          </p>
        )}

        {groupPhotos.length > 0 && (
          <div className="masonry masonry--tight">
            {groupPhotos.slice(0, 6).map((photo) => (
              <figure key={photo.id}>
                <MediaView url={photo.url} type={photo.type} title={photo.title || ''} />
                {photo.caption && <figcaption>{photo.caption}</figcaption>}
              </figure>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
