/** The staff photos of okatanass.com (data/staff-photos.json), for everybody who has not added an own photo. */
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
  return found ? asset(`photos/staff/${found.file}`) : '';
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
