import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import HelperStage from '../../components/helper/HelperStage.jsx';
import { asset } from '../../utils/asset.js';
import { BOOKLETS, GUIDES, MEDIA, QUESTIONS, READERS, ROLE_NAMES, guideById, newsOf, searchGuide } from '../../data/guide.js';

const SITE = 'https://okatanasecondaryschool.web.app';
const length = (time) => { const seconds = Math.round(time); return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`; };
const size = (kb) => (kb > 1000 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`);
const stepCount = (guide) => guide.chapters.reduce((sum, chapter) => sum + chapter.steps.length, 0);
const askTatePasi = () => window.dispatchEvent(new Event('ask-tate-pasi'));

/** The steps somebody has already done, kept in this browser. */
function useDone() {
  const [done, setDone] = useState(() => {
    try { return new Set(JSON.parse(localStorage.getItem('guide-done') || '[]')); } catch { return new Set(); }
  });
  const toggle = (key) => setDone((current) => {
    const next = new Set(current);
    if (next.has(key)) next.delete(key); else next.add(key);
    try { localStorage.setItem('guide-done', JSON.stringify([...next])); } catch { /* private window */ }
    return next;
  });
  return [done, toggle];
}
const doneIn = (guide, done) => guide.chapters.reduce((sum, chapter, c) => sum + chapter.steps.filter((step, s) => done.has(`${guide.id}-${c + 1}-${s + 1}`)).length, 0);

function Questions({ items }) {
  return (
    <div className="guide-questions">
      {items.map((item) => (
        <details key={item.q}>
          <summary>{item.q}</summary>
          <p>{item.a}</p>
        </details>
      ))}
    </div>
  );
}

function GuideCard({ guide, done }) {
  const ready = doneIn(guide, done);
  const all = stepCount(guide);
  return (
    <Link className="guide-card" to={`/guide/${guide.id}`}>
      <span className="guide-card__picture">
        <img src={asset(`guide/posters/${guide.id}.webp`)} alt="" width="640" height="360" loading="lazy" decoding="async" />
        <span className="guide-card__play" aria-hidden="true" />
        <span className="guide-card__time">{length(guide.seconds)}</span>
      </span>
      <span className="guide-card__text">
        <strong>{guide.title}</strong>
        <span>{guide.about}</span>
        <small>{ready === 0 ? `${all} steps with pictures` : ready === all ? 'You have done all steps' : `${ready} of ${all} steps done`}</small>
      </span>
      {ready > 0 && <span className="guide-card__bar" aria-hidden="true"><i style={{ width: `${(ready / all) * 100}%` }} /></span>}
    </Link>
  );
}

function Overview() {
  const [params, setParams] = useSearchParams();
  const [done] = useDone();
  const who = READERS.find((reader) => reader.id === params.get('for')) || READERS[0];
  const text = params.get('q') || '';
  const found = useMemo(() => searchGuide(text), [text]);
  const change = (next) => setParams((old) => {
    const now = new URLSearchParams(old);
    Object.entries(next).forEach(([key, value]) => (value ? now.set(key, value) : now.delete(key)));
    return now;
  }, { replace: true });
  const questions = who.id === 'all' ? QUESTIONS : QUESTIONS.filter((item) => item.who.includes(who.id));
  const booklets = who.id === 'all' ? BOOKLETS : BOOKLETS.filter((item) => item.id === who.pdf || (item.id === 'email' && who.guides.includes('email')));
  const nothing = found && !found.guides.length && !found.steps.length && !found.questions.length;

  return (
    <>
      <section className="guide-hero">
        <div className="container guide-hero__inner">
          <div>
            <h1>How can we help you?</h1>
            <p>Short videos, pictures of every step, and booklets to print. Everything here uses invented names.</p>
            <label className="guide-search">
              <span className="sr-only">Search the guide</span>
              <input type="search" value={text} placeholder="Search, for example: enter marks" onChange={(event) => change({ q: event.target.value })} />
            </label>
          </div>
          <button type="button" className="guide-hero__helper" onClick={askTatePasi} aria-label="Ask Tate Pasi, the school helper">
            <HelperStage mood="wave" />
            <span>Or ask me</span>
          </button>
        </div>
      </section>

      {found ? (
        <section className="container guide-section" aria-live="polite">
          {nothing && <p className="guide-nothing">Nothing found for "{text}". Try another word, or <button type="button" className="link-button" onClick={askTatePasi}>ask Tate Pasi</button>.</p>}
          {found.guides.length > 0 && (<><h2>Guides</h2><div className="guide-grid">{found.guides.map((guide) => <GuideCard key={guide.id} guide={guide} done={done} />)}</div></>)}
          {found.steps.length > 0 && (
            <>
              <h2>Steps</h2>
              <ul className="guide-hits">
                {found.steps.map(({ guide, chapter, step, at }) => (
                  <li key={`${guide.id}-${at}`}>
                    <Link to={`/guide/${guide.id}#step-${at}`}>
                      <img src={asset(`guide/steps/${step.img}`)} alt="" loading="lazy" />
                      <span><small>{guide.title}, {chapter.title}</small>{step.t}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
          {found.questions.length > 0 && (<><h2>Questions</h2><Questions items={found.questions} /></>)}
        </section>
      ) : (
        <>
          <section className="container guide-section">
            <h2 id="who">Who are you?</h2>
            <div className="guide-readers" role="group" aria-labelledby="who">
              {READERS.map((reader) => (
                <button key={reader.id} type="button" aria-pressed={reader.id === who.id} onClick={() => change({ for: reader.id === 'all' ? '' : reader.id })}>
                  <strong>{reader.name}</strong>
                  <span>{reader.hint}</span>
                </button>
              ))}
            </div>
            <div className="guide-grid">
              {who.guides.map((id) => <GuideCard key={id} guide={guideById(id)} done={done} />)}
            </div>
          </section>

          <section className="guide-band">
            <div className="container guide-section">
              <h2>To print or to send</h2>
              <ul className="guide-files">
                {booklets.map((item) => (
                  <li key={item.id}>
                    <a href={asset(`guide/booklets/okatana-portal-${item.id}.pdf`)} target="_blank" rel="noreferrer">
                      <img src={asset(`guide/booklets/${item.id}.webp`)} alt="" width="120" height="170" loading="lazy" />
                      <span><strong>{item.name}</strong>{item.text}<small>PDF on the letterhead of the school</small></span>
                    </a>
                  </li>
                ))}
                {['all', 'principal', 'teacher'].includes(who.id) && (
                  <li>
                    <a href={`${MEDIA}okatana-portal-training.pptx`}>
                      <img src={asset('guide/booklets/training.webp')} alt="" width="220" height="124" loading="lazy" />
                      <span><strong>Presentation for a training</strong>The whole portal for a staff meeting, with notes for the speaker.<small>PowerPoint</small></span>
                    </a>
                  </li>
                )}
              </ul>
            </div>
          </section>

          <section className="container guide-section">
            <h2>Questions we often get</h2>
            <Questions items={questions} />
            <p className="muted">Still stuck? The school office helps you: 065 221 310 or info@okatanass.com.</p>
          </section>
        </>
      )}
    </>
  );
}

function Chapter({ guide, chapter, number, done, toggle, onPlay }) {
  const [moving, setMoving] = useState(false);
  return (
    <section className="guide-chapter" id={`part-${number}`}>
      <header>
        <h2><span>{number}</span>{chapter.title}</h2>
        {chapter.gif && <div>
          <button type="button" className="button button--ghost button--small" onClick={() => onPlay(chapter.start)}>Watch this part</button>
          <button type="button" className="button button--ghost button--small" aria-pressed={moving} onClick={() => setMoving(!moving)}>{moving ? 'Show the steps' : `Show it moving (${size(chapter.gifKB)})`}</button>
        </div>}
      </header>
      {moving ? (
        <figure className={`guide-moving ${chapter.phone ? 'is-phone' : ''}`}>
          <img src={`${MEDIA}gif/${chapter.gif}`} width={chapter.gifSize[0]} height={chapter.gifSize[1]} alt={`Animated picture of all steps: ${chapter.steps.map((step) => step.t).join(' ')}`} />
        </figure>
      ) : (
        <ol className={`guide-steps ${chapter.phone ? 'is-phone' : ''}`}>
          {chapter.steps.map((step, index) => {
            const key = `${guide.id}-${number}-${index + 1}`;
            return (
              <li key={key} id={`step-${number}-${index + 1}`} className={done.has(key) ? 'is-done' : ''}>
                {step.img && <img src={asset(`guide/steps/${step.img}`)} width={step.size[0]} height={step.size[1]} alt="" loading="lazy" decoding="async" />}
                <div>
                  <p><b>{index + 1}</b>{step.t}</p>
                  <label><input type="checkbox" checked={done.has(key)} onChange={() => toggle(key)} /> Done</label>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

function Reader({ guide }) {
  const video = useRef(null);
  const location = useLocation();
  const navigate = useNavigate();
  const [done, toggle] = useDone();
  const [now, setNow] = useState(0);
  const [copied, setCopied] = useState(false);
  const ready = doneIn(guide, done);
  const all = stepCount(guide);
  const list = READERS.find((reader) => reader.guides[0] === guide.id) || READERS.find((reader) => reader.id !== 'all' && reader.guides.includes(guide.id)) || READERS[0];
  const next = guideById(list.guides[(list.guides.indexOf(guide.id) + 1) % list.guides.length]);
  const booklet = BOOKLETS.find((item) => item.id === ({ marks: 'teacher', 'first-sign-in': 'teacher', tour: '' }[guide.id] ?? guide.id));
  const address = `${SITE}/guide/${guide.id}`;

  useEffect(() => { document.title = `${guide.title} · Guide · Okatana Secondary School`; }, [guide]);
  useEffect(() => {
    if (!location.hash) return undefined;
    const timer = window.setTimeout(() => document.querySelector(location.hash)?.scrollIntoView({ block: 'center' }), 250);
    return () => window.clearTimeout(timer);
  }, [location.hash, guide.id]);

  const play = (seconds) => {
    const player = video.current;
    player.scrollIntoView({ block: 'center', behavior: 'smooth' });
    const go = () => { player.currentTime = seconds; player.play().catch(() => {}); };
    if (player.readyState > 0) go();
    else { player.addEventListener('loadedmetadata', go, { once: true }); player.load(); }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(address); setCopied(true); window.setTimeout(() => setCopied(false), 2500); } catch { window.prompt('Copy this address', address); }
  };
  const part = guide.chapters.reduce((found, chapter, index) => (chapter.gif && now >= chapter.start - 0.2 ? index : found), -1);

  return (
    <article className="guide-page">
      <div className="guide-top">
        <div className="container">
          <nav aria-label="Where you are"><Link to="/guide">All guides</Link></nav>
          <h1>{guide.title}</h1>
          <p>{guide.about}</p>
          {newsOf(guide.id) && <p className="guide-news"><strong>New since January 2027.</strong> {newsOf(guide.id)}</p>}
          <div className="guide-player">
            <div>
              {/* The captions are on from the start, because many people watch without sound. */}
              <video key={guide.id} ref={video} controls preload="none" playsInline crossOrigin="anonymous" poster={asset(`guide/posters/${guide.id}.webp`)} onTimeUpdate={(event) => setNow(event.target.currentTime)}>
                <source src={`${MEDIA}video/${guide.id}.mp4`} type="video/mp4" />
                <track kind="captions" src={`${MEDIA}video/${guide.id}.vtt`} srcLang="en" label="English" />
                Your browser cannot play this video. The steps below show the same with pictures.
              </video>
              <p className="guide-player__facts">{ROLE_NAMES[guide.role]}. Video with sound, {length(guide.seconds)} minutes, {size(guide.videoKB)}. <a href={`${MEDIA}video/${guide.id}.mp4`} download>Save the video</a></p>
            </div>
            <ol className="guide-parts">
              {guide.chapters.filter((chapter) => chapter.gif).map((chapter, index) => (
                <li key={chapter.title}>
                  <button type="button" className={index === part ? 'is-now' : ''} onClick={() => play(chapter.start)}>
                    <b>{index + 1}</b><span>{chapter.title}</span><small>{length(chapter.start)}</small>
                  </button>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>

      <div className="container guide-body">
        <div className="guide-progress">
          <span>{ready === all ? 'Well done, you have done all steps.' : `${ready} of ${all} steps done`}</span>
          <progress max={all} value={ready}>{ready}</progress>
        </div>
        {guide.chapters.map((chapter, index) => <Chapter key={`${guide.id}-${chapter.title}`} guide={guide} chapter={chapter} number={index + 1} done={done} toggle={toggle} onPlay={play} />)}

        <footer className="guide-end">
          <div className="button-row">
            {booklet && <a className="button" href={asset(`guide/booklets/okatana-portal-${booklet.id}.pdf`)} target="_blank" rel="noreferrer">Booklet to print (PDF)</a>}
            <a className="button button--ghost" href={`https://wa.me/?text=${encodeURIComponent(`${guide.title}: ${address}`)}`} target="_blank" rel="noreferrer">Send by WhatsApp</a>
            <button type="button" className="button button--ghost" onClick={copy}>{copied ? 'Address copied' : 'Copy the address'}</button>
          </div>
          <button type="button" className="guide-next" onClick={() => navigate(`/guide/${next.id}`)}>
            <img src={asset(`guide/posters/${next.id}.webp`)} alt="" width="200" height="112" loading="lazy" />
            <span><small>Next guide</small><strong>{next.title}</strong></span>
          </button>
        </footer>
      </div>
    </article>
  );
}

export default function Guide() {
  const { id } = useParams();
  const guide = id && guideById(id);
  if (guide) return <Reader guide={guide} />;
  return <Overview />;
}
