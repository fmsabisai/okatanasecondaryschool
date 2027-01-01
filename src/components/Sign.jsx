import React from 'react';
import Icon from './Icon.jsx';

/** The shapes of the school's shield, once for the whole website: for portraits and for small signs. */
export function ShieldShapes() {
  return (
    <svg className="shield-shapes" aria-hidden="true" focusable="false">
      <clipPath id="portrait-shield" clipPathUnits="objectBoundingBox"><path d="M0 0H1V.755C1 .87 .87 .905 .72 .945C.62 .97 .55 .985 .5 1C.45 .985 .38 .97 .28 .945C.13 .905 0 .87 0 .755Z" /></clipPath>
      <clipPath id="sign-shield" clipPathUnits="objectBoundingBox"><path d="M.5 0C.643 .09 .81 .12 1 .12V.58C1 .82 .738 .94 .5 1C.262 .94 0 .82 0 .58V.12C.19 .12 .357 .09 .5 0Z" /></clipPath>
    </svg>
  );
}

/** An icon on a small shield: the mark of this website for headings, messages and lists. tone: blue, gold, green, red, teal or slate. */
export default function Sign({ icon, size = 44, tone = 'blue', className = '' }) {
  return (
    <span className={`sign sign--${tone} ${className}`} style={{ '--sign': `${size}px` }} aria-hidden="true">
      <Icon name={icon} size={Math.round(size * 0.58)} />
    </span>
  );
}

/** The large shield with a gold edge. Inside something with the class `turns` it turns to its gold side when somebody points at it. */
export function Emblem({ icon, size = 76, className = '' }) {
  return (
    <span className={`emblem ${className}`} style={{ '--sign': `${size}px` }} aria-hidden="true">
      <span className="emblem__turn">
        <span className="emblem__side"><Icon name={icon} size={Math.round(size * 0.52)} /></span>
        <span className="emblem__side emblem__side--back"><Icon name={icon} size={Math.round(size * 0.52)} /></span>
      </span>
    </span>
  );
}

/** A heading with its sign. Links to the whole page go in `children`. */
export function SectionHead({ icon, title, children }) {
  return (
    <div className="section-head">
      <h2 className="section-title">
        <Sign icon={icon} size={40} />
        {title}
      </h2>
      {children}
    </div>
  );
}

/** The top of a public page. */
export function PageHero({ icon, title, children }) {
  return (
    <header className="page-hero turns">
      <div className="page-hero__inner">
        <div>
          <h1>{title}</h1>
          <p className="lede">{children}</p>
        </div>
        <Emblem icon={icon} size={148} />
      </div>
    </header>
  );
}
