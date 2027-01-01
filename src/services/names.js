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
