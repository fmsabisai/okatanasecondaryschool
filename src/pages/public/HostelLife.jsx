import React, { useEffect, useState } from 'react';
import MediaView from '../../components/MediaView.jsx';
import { Link } from 'react-router-dom';
import { getEntriesByCategory } from '../../services/ragService.js';
import { lms } from '../../services/lmsService.js';
import { Spinner } from '../../components/ui.jsx';

const TIME_LINE = /^\s*(\d{1,2}[:h.]\d{2})\s*(?:[-–—]\s*(\d{1,2}[:h.]\d{2}))?\s*[-–—:]?\s*(.+)$/;

/** Turns routine text such as "05:30 – Wake up\n06:00 – Study" into timeline rows. */
function parseRoutine(content) {
  const lines = String(content).split(/\n|;\s*/).map((line) => line.trim()).filter(Boolean);
  const rows = lines.map((line) => {
    const match = line.match(TIME_LINE);
    return match ? { time: match[2] ? `${match[1]}–${match[2]}` : match[1], text: match[3] } : null;
  });
  return rows.every(Boolean) && rows.length > 1 ? rows : null;
}

function EntryBlock({ entry }) {
  const routine = parseRoutine(entry.content);
  return (
    <article className="card">
      <h3>{entry.title}</h3>
      {routine ? (
        <ol className="routine">
          {routine.map((row, index) => (
            <li key={index}>
              <time>{row.time}</time>
              <span>{row.text}</span>
            </li>
          ))}
        </ol>
      ) : (
        String(entry.content)
          .split(/\n{2,}/)
          .map((paragraph, index) => <p key={index}>{paragraph}</p>)
      )}
    </article>
  );
}

export default function HostelLife() {
  const [entries, setEntries] = useState(null);
  const [photos, setPhotos] = useState([]);

  useEffect(() => {
    let active = true;
    Promise.all([getEntriesByCategory('hostel'), getEntriesByCategory('hostel-routine'), getEntriesByCategory('hostel-guidelines')])
      .then(([overview, routine, guidelines]) => {
        if (active) setEntries({ overview, routine, guidelines });
      })
      .catch(() => active && setEntries({ overview: [], routine: [], guidelines: [] }));
    return () => {
      active = false;
    };
  }, []);

  useEffect(
    () =>
      lms.subscribeGallery(
        (items) => setPhotos(items.filter((item) => String(item.category).toLowerCase() === 'hostel')),
        () => setPhotos([])
      ),
    []
  );

  return (
    <main className="page">
      <header className="page-hero">
        <p className="eyebrow">Boarding</p>
        <h1>Hostel &amp; boarding life</h1>
        <p className="lede">Life in the Okatana hostels: who looks after our boarders, how the day runs and what we expect of every boarder.</p>
      </header>

      {entries === null ? (
        <Spinner label="Loading hostel information" />
      ) : (
        <>
          <section className="container section">
            <h2 className="section-title">About the hostel</h2>
            <div className="card-grid">
              {entries.overview.map((entry) => (
                <EntryBlock key={entry.id} entry={entry} />
              ))}
            </div>
          </section>

          <section className="section section--tint">
            <div className="container split">
              <div>
                <h2 className="section-title">Daily routine</h2>
                {entries.routine.length ? (
                  entries.routine.map((entry) => <EntryBlock key={entry.id} entry={entry} />)
                ) : (
                  <p className="muted">
                    The hostel's daily routine will be published here by the school. For the current routine, please contact the hostel staff
                    through the school office on 065 221 310.
                  </p>
                )}
              </div>
              <div>
                <h2 className="section-title">Boarding guidelines</h2>
                {entries.guidelines.length ? (
                  entries.guidelines.map((entry) => <EntryBlock key={entry.id} entry={entry} />)
                ) : (
                  <p className="muted">
                    Boarding guidelines and the list of items to bring will be published here. Until then, please request them from the school
                    office or email info@okatanass.com.
                  </p>
                )}
              </div>
            </div>
          </section>
        </>
      )}

      <section className="container section">
        <div className="section-head">
          <h2 className="section-title">Hostel photos</h2>
          <Link to="/gallery" className="link-arrow">
            Full gallery
          </Link>
        </div>
        {photos.length ? (
          <div className="masonry">
            {photos.slice(0, 9).map((photo) => (
              <figure key={photo.id}>
                <MediaView url={photo.url} type={photo.type} title={photo.title || 'Hostel photo'} />
                {photo.caption && <figcaption>{photo.caption}</figcaption>}
              </figure>
            ))}
          </div>
        ) : (
          <p className="muted">Hostel photographs will appear here once the school adds them.</p>
        )}
      </section>
    </main>
  );
}
