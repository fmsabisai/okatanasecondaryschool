import React, { useEffect, useState } from 'react';
import MediaView from '../../components/MediaView.jsx';
import { getEntriesByCategory } from '../../services/ragService.js';
import { lms } from '../../services/lmsService.js';
import { Spinner } from '../../components/ui.jsx';
import { Emblem, PageHero } from '../../components/Sign.jsx';

const GROUPS = [
  { id: 'sports', label: 'Sports', blurb: 'Teams, training and inter-school competition.' },
  { id: 'stem', label: 'STEM', blurb: 'Science, technology, engineering and mathematics clubs and competitions.' },
  { id: 'culture', label: 'Debate & culture', blurb: 'Debate, public speaking, choir, drama and cultural clubs.' }
];

const ICONS = { sports: 'soccer-ball', stem: 'flask', culture: 'chats-circle' };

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
      <PageHero icon="soccer-ball" title="Extra-curricular activities">
        Sport, STEM and debate build the teamwork, commitment and confidence that our values stand for.
      </PageHero>

      <section className="container section">
        <div className="doors" role="tablist" aria-label="Activity groups">
          {GROUPS.map((item) => (
            <button key={item.id} type="button" role="tab" aria-selected={active === item.id} className={`door turns ${active === item.id ? 'is-open' : ''}`} onClick={() => setActive(item.id)}>
              <Emblem icon={ICONS[item.id]} size={70} />
              <span>
                <strong>{item.label}</strong>
                <small>{item.blurb}</small>
              </span>
            </button>
          ))}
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
