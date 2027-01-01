/** "ASHIPALA Gotlieb", "Mr Gotlieb Ashipala" and "Gotlieb Ashipala" are one person. */
const words = (name) =>
  String(name || '')
    .toLowerCase()
    .replace(/^(mr|ms|mrs|miss|dr|tate|meme)\.?\s+/, '')
    .split(/[^\p{L}]+/u)
    .filter(Boolean)
    .sort()
    .join(' ');

export const sameName = (one, other) => Boolean(words(one)) && words(one) === words(other);

/** Lessons of a position without a teacher keep a name of their own, so that a new teacher gets exactly these: "Awaiting replacement (Mathematics)". People see only the first part. */
export const AWAITING = 'Awaiting replacement';
export const NOBODY = 'No teacher';
export const shownName = (name) => String(name || '').replace(/(Awaiting replacement|No teacher) \([^)]*\)/g, '$1');
