/** The staff photos (data/staff-photos.json), for everybody who has not added an own photo: the school's portraits of 2024 in
    public/portraits, or else the small picture from okatanass.com. */
import { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from './firebase.js';
import { asset } from '../utils/asset.js';
import { sameName } from './names.js';

let list = null;
export const loadStaffPhotos = () =>
  (list ||= fetch(asset('data/staff-photos.json'))
    .then((response) => response.json())
    .then((data) => data.people)
    .catch(() => {
      list = null;
      return [];
    }));

export function photoOf(name, photos) {
  const found = photos.find((item) => sameName(item.name, name));
  if (!found) return '';
  return asset(found.portrait ? `portraits/${found.portrait}-s.webp` : `photos/staff/${found.file}`);
}

const largeOf = (photoURL) => (/\/portraits\/[a-z-]+-s\.webp$/.test(photoURL || '') ? photoURL.replace(/-s\.webp$/, '.webp') : '');

/** The middle size for the staff cards, cut around the head; '' when there is only a small photo. */
export const cardPhotoOf = (person) => person.photo || largeOf(person.photoURL).replace(/\.webp$/, '-m.webp');

const large = {};
/** The large portrait of somebody for the card, '' when there is only a small photo. An uploaded one is shown in the middle size until the large one is here. */
export function usePortrait(person) {
  const [loaded, setLoaded] = useState({});
  const id = person?.photo ? person.photoId : '';
  useEffect(() => {
    if (!id) return undefined;
    let live = true;
    const key = `${id} ${person.photo.length}`;
    (large[key] ||= getDoc(doc(db, 'staffPhotos', id)).then((found) => found.data()?.image || '').catch(() => { delete large[key]; return ''; })).then((image) => live && setLoaded({ id, image }));
    return () => { live = false; };
  }, [id, person?.photo]);
  if (!person) return '';
  return person.photo ? (loaded.id === id && loaded.image) || person.photo : largeOf(person.photoURL);
}

/** The photo of one staff member, '' while it loads or when there is none. */
export function useStaffPhoto(name) {
  const [photo, setPhoto] = useState('');
  useEffect(() => {
    let live = true;
    loadStaffPhotos().then((photos) => live && setPhoto(name ? photoOf(name, photos) : ''));
    return () => {
      live = false;
    };
  }, [name]);
  return photo;
}
