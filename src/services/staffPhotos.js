/** The staff photos (data/staff-photos.json), for everybody who has not added an own photo: the school's portraits of 2024 in
    public/portraits, or else the small picture from okatanass.com. */
import { useEffect, useState } from 'react';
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

/** The middle size for the staff cards, cut around the head; '' when there is only a small photo. */
export const cardPhotoOf = (photoURL) => portraitOf(photoURL).replace(/\.webp$/, '-m.webp');

/** The large portrait (two to three) that belongs to a small one, '' when there is only the small one. */
export const portraitOf = (photoURL) => (/\/portraits\/[a-z-]+-s\.webp$/.test(photoURL || '') ? photoURL.replace(/-s\.webp$/, '.webp') : '');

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
