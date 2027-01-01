import React, { useCallback, useEffect, useRef, useState } from 'react';
import { asset } from '../utils/asset.js';
import { Link } from 'react-router-dom';
import { lms } from '../services/lmsService.js';
import CrestStage from './crest/CrestStage.jsx';

/**
 * Built-in slides with real photographs of the school (public/home), shown until the
 * principal adds own ones (Website content → Hero carousel). Text is limited to verified facts.
 * `photo` is the name of the file, `focus` the part of it that has to stay visible on every screen.
 */
const DEFAULT_SLIDES = [
  {
    id: 'default-heritage',
    kicker: 'Since 1932',
    title: 'Striving for Success',
    text: 'A Christian-oriented public school at Ekuku, Okatana, in the Oshana Region — founded by missionaries in 1932.',
    ctaLabel: 'Meet our staff',
    ctaLink: '/staff',
    photo: 'campus',
    focus: '55% 65%',
    imageAlt: 'The school yard with its old trees between the classroom buildings',
    showCrest: true
  },
  {
    id: 'default-results',
    kicker: '2024 national results',
    title: 'From 50th to 3rd in Namibia',
    text: 'First in the Oshana Region in the senior secondary and AS level ratings — thanks to learners and staff working smarter and harder.',
    ctaLabel: 'Read the notices',
    ctaLink: '/notices',
    photo: 'learners',
    focus: '72% 60%',
    imageAlt: 'Learners in school uniform walk to their next lesson'
  },
  {
    id: 'default-academics',
    kicker: 'Grades 8 – 11 and AS level',
    title: 'Science, technology, commerce and languages',
    text: 'From Oshindonga and English to Computer Science, Biology and Accounting, with AS level in up to five subjects.',
    ctaLabel: 'See class timetables',
    ctaLink: '/timetables',
    photo: 'computers',
    focus: '78% 40%',
    imageAlt: 'A learner writes a document in the computer laboratory'
  },
  {
    id: 'default-practical',
    kicker: 'Practical subjects',
    title: 'Learning with our hands',
    text: 'Woodwork and other practical subjects are taught in our own workshops and classrooms.',
    ctaLabel: 'See class timetables',
    ctaLink: '/timetables',
    photo: 'workshop',
    focus: '60% 50%',
    imageAlt: 'The woodwork workshop with a table saw, workbenches and planks on the wall'
  },
  {
    id: 'default-hostel',
    kicker: 'Boarding',
    title: 'A home away from home',
    text: 'Hostel life with dedicated hostel staff. Explore the campus on our interactive tour.',
    ctaLabel: 'Take the campus tour',
    ctaLink: '/gallery',
    photo: 'trees',
    focus: '62% 45%',
    imageAlt: 'A path under tall trees between the school buildings'
  }
];

const AUTO_ADVANCE_MS = 6500;

export default function HeroCarousel() {
  const [slides, setSlides] = useState(DEFAULT_SLIDES);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const touchStart = useRef(null);
  const reducedMotion = useRef(
    typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );

  useEffect(
    () =>
      lms.subscribeHeroSlides(
        (remoteSlides) => {
          if (remoteSlides.length > 0) {
            setSlides(remoteSlides);
            setIndex(0);
          }
        },
        () => setSlides(DEFAULT_SLIDES)
      ),
    []
  );

  const go = useCallback(
    (next) => {
      setIndex((current) => (next === undefined ? (current + 1) % slides.length : (next + slides.length) % slides.length));
    },
    [slides.length]
  );

  useEffect(() => {
    if (paused || reducedMotion.current || slides.length < 2) return undefined;
    const timer = window.setTimeout(() => go(), AUTO_ADVANCE_MS);
    return () => window.clearTimeout(timer);
  }, [index, paused, go, slides.length]);

  const onKeyDown = (event) => {
    if (event.key === 'ArrowRight') go(index + 1);
    if (event.key === 'ArrowLeft') go(index - 1);
  };

  const onTouchStart = (event) => {
    touchStart.current = event.touches[0].clientX;
  };

  const onTouchEnd = (event) => {
    if (touchStart.current === null) return;
    const delta = event.changedTouches[0].clientX - touchStart.current;
    if (Math.abs(delta) > 50) go(delta < 0 ? index + 1 : index - 1);
    touchStart.current = null;
  };

  return (
    <section
      className="hero"
      data-depth="top"
      aria-roledescription="carousel"
      aria-label="Campus life at Okatana Secondary School"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onKeyDown={onKeyDown}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      {slides.map((slide, slideIndex) => {
        const active = slideIndex === index;
        return (
          <article
            key={slide.id}
            className={`hero__slide hero__slide--${slide.theme || 'teal'} ${slide.showCrest ? 'hero__slide--crest' : ''} ${active ? 'is-active' : ''}`}
            aria-roledescription="slide"
            aria-label={`${slideIndex + 1} of ${slides.length}`}
            aria-hidden={!active}
          >
            {slide.photo ? (
              (slideIndex === index || slideIndex === (index + 1) % slides.length) && (
                <img
                  className="hero__image"
                  src={asset(`home/${slide.photo}-1920.webp`)}
                  srcSet={`${asset(`home/${slide.photo}-960.webp`)} 960w, ${asset(`home/${slide.photo}-1920.webp`)} 1920w`}
                  sizes="100vw"
                  style={{ objectPosition: slide.focus }}
                  alt={slide.imageAlt}
                />
              )
            ) : slide.imageUrl ? (
              <img className="hero__image" src={slide.imageUrl} alt={slide.imageAlt || ''} loading={slideIndex === 0 ? 'eager' : 'lazy'} />
            ) : (
              <div className="hero__art" aria-hidden="true">
                <svg viewBox="0 0 800 400" preserveAspectRatio="xMidYMid slice">
                  <circle cx="640" cy="90" r="58" className="hero__sun" />
                  <path d="M0 300 Q 200 250 400 290 T 800 270 V400 H0Z" className="hero__dune hero__dune--back" />
                  <path d="M0 330 Q 220 290 420 330 T 800 320 V400 H0Z" className="hero__dune hero__dune--front" />
                  <g className="hero__palm" transform="translate(140 220)">
                    <path d="M0 110 C4 70 6 40 2 0" />
                    <path d="M2 0 C-30 -8 -52 6 -64 22 M2 0 C30 -12 54 -2 66 14 M2 0 C-12 -26 -34 -34 -50 -30 M2 0 C14 -28 36 -36 54 -30" />
                  </g>
                  <g className="hero__building" transform="translate(470 210)">
                    <rect x="0" y="40" width="210" height="80" />
                    <path d="M-12 44 L105 0 L222 44Z" />
                    <rect x="92" y="70" width="26" height="50" className="hero__door" />
                    <rect x="22" y="62" width="22" height="18" className="hero__window" />
                    <rect x="56" y="62" width="22" height="18" className="hero__window" />
                    <rect x="132" y="62" width="22" height="18" className="hero__window" />
                    <rect x="166" y="62" width="22" height="18" className="hero__window" />
                  </g>
                </svg>
              </div>
            )}
            {(slide.photo || slide.imageUrl) && <span className="hero__shade" aria-hidden="true" />}
            <div className="hero__content container">
              {slide.kicker && <p className="hero__kicker">{slide.kicker}</p>}
              <h1 className="hero__title">{slide.title}</h1>
              {slide.text && <p className="hero__text">{slide.text}</p>}
              {slide.ctaLabel && slide.ctaLink && (
                <Link className="button button--light" to={slide.ctaLink} tabIndex={active ? 0 : -1}>
                  {slide.ctaLabel}
                </Link>
              )}
            </div>
          </article>
        );
      })}

      <CrestStage large={Boolean(slides[index]?.showCrest)} />

      {slides.length > 1 && (
        <div className="hero__controls container">
          <button type="button" className="hero__arrow" onClick={() => go(index - 1)} aria-label="Previous slide">
            ‹
          </button>
          <div className="hero__dots" role="tablist" aria-label="Choose slide">
            {slides.map((slide, slideIndex) => (
              <button
                key={slide.id}
                type="button"
                role="tab"
                aria-selected={slideIndex === index}
                aria-label={`Slide ${slideIndex + 1}: ${slide.title}`}
                className={slideIndex === index ? 'is-active' : ''}
                onClick={() => go(slideIndex)}
              />
            ))}
          </div>
          <button type="button" className="hero__arrow" onClick={() => go(index + 1)} aria-label="Next slide">
            ›
          </button>
        </div>
      )}
    </section>
  );
}
