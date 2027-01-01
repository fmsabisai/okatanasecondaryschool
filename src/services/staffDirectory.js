/**
 * Everybody on the public staff page, and the timetable of each teacher.
 *
 * Teachers with an account have a card of their own (staffProfiles). All others come from the list
 * of teachers (staffRoster, kept under Teacher accounts; until it is loaded there, data/staff.json,
 * taken from okatanass.com). Nobody has to sign in first to be shown.
 *
 * Timetables come from the office's import (teacherTimetables), or else from data/timetables.json.
 */
import { lms } from './lmsService.js';
import { ROLES, designationLabel, staffTypeFor } from './roles.js';
import { AWAITING, sameName } from './names.js';
import { loadStaffPhotos, photoOf } from './staffPhotos.js';
import { designationsOf, staffAccounts } from './staffAccounts.js';
import { asset } from '../utils/asset.js';
import { formatDate } from '../utils/exportHelper.js';

const files = {};
const load = (file, pick) => (files[file] ||= fetch(asset(`data/${file}`)).then((response) => response.json()).then(pick).catch(() => { delete files[file]; return []; }));

/** One list from several sources: `next` runs again whenever one of them changes. */
function combine(sources, next) {
  const values = {};
  const names = Object.keys(sources);
  let open = true;
  const stops = names.map((name) =>
    sources[name]((value) => {
      if (!open) return;
      values[name] = value;
      if (names.every((item) => item in values)) next(values);
    })
  );
  return () => {
    open = false;
    stops.forEach((stop) => stop && stop());
  };
}

const once = (promise) => (callback) => {
  promise.then(callback);
  return () => {};
};

const rank = (person) => (person.position === 'Principal' ? 0 : person.position === 'Deputy Principal' ? 10 : (person.designations || []).some((item) => item.title === 'Head of Department') ? 50 : 500);

/** A person of the list in the form of a staff card. */
function cardOf(person) {
  const designations = designationsOf(person);
  const roles = [person.role || ROLES.TEACHER];
  return {
    id: person.id,
    displayName: person.name,
    position: designations.length ? designationLabel(designations[0]) : person.role === ROLES.HOSTEL ? 'Hostel staff' : person.role === 'office' ? 'School office' : 'Teacher',
    designations,
    department: person.department || '',
    subjects: person.subjects || [],
    qualifications: person.qualifications || '',
    bio: person.bio || '',
    staffType: staffTypeFor(roles, designations)
  };
}

/** A position that waits for a new person: a card like the others, without a person on it. */
function cardOfPost(post, taught) {
  const top = post.position === 'Principal';
  return {
    ...cardOf({ ...post, name: AWAITING, id: `post-${post.id}` }),
    ...(top ? { position: 'Principal', staffType: staffTypeFor([ROLES.PRINCIPAL]) } : {}),
    vacant: true,
    postId: post.id,
    lessonName: post.label,
    advertised: Boolean(post.advertised),
    closing: post.closing || '',
    photo: '',
    photoId: '',
    photoURL: '',
    rosterId: '',
    classes: (post.classes || []).filter((name) => !taught.has(name.toUpperCase()))
  };
}

/** For a position without a person: that it is open, and until when somebody can apply. */
export function openLine({ advertised, closing }) {
  if (!advertised) return 'The new person is introduced here soon.';
  if (!closing) return 'This position is advertised.';
  const day = formatDate(`${closing}T12:00:00`);
  return new Date(`${closing}T23:59:59`) < new Date() ? `Applications closed on ${day}.` : `Advertised. Apply until ${day}.`;
}

/** posts: positions that are open now (staffPosts). */
export function mergeStaff({ cards, roster, classes, photos, posts = [] }) {
  const belongs = (person, card) => (person.uid && person.uid === card.id) || sameName(person.name, card.displayName);
  const taught = new Set(classes.filter((item) => item.classTeacherUid || item.classTeacherName).map((item) => item.name.toUpperCase()));
  const own = cards
    // Somebody who left, or does not want to be shown.
    .filter((card) => card.visible !== false)
    .map((card) => {
      const person = roster.find((item) => belongs(item, card));
      const position = card.position || 'Teacher';
      return {
        ...card,
        position,
        // Cards that were first saved by the person do not have the section yet.
        staffType: card.staffType || staffTypeFor([position === 'Principal' ? ROLES.PRINCIPAL : ROLES.TEACHER], card.designations || []),
        department: card.department || person?.department || '',
        subjects: card.subjects?.length ? card.subjects : person?.subjects || [],
        person
      };
    });
  const others = roster.filter((person) => !cards.some((card) => belongs(person, card))).map((person) => ({ ...cardOf(person), person }));
  const people = [...own, ...others].map(({ person, ...card }) => ({
    ...card,
    rosterId: person?.id || '',
    // The photo that the office or the teacher cut for the cards. photoId is the document with the large one.
    photo: card.photo || person?.photo || '',
    photoId: card.photo ? card.photoId || '' : person?.photoId || '',
    // An address of the old small pictures is not an own photo.
    photoURL: card.photo || person?.photo || (!/\/photos\/staff\//.test(card.photoURL || '') && card.photoURL) || photoOf(card.displayName, photos),
    classes: [
      ...classes.filter((item) => (item.classTeacherUid ? item.classTeacherUid === card.id : sameName(item.classTeacherName, card.displayName))).map((item) => item.name),
      // The portal knows better than the list who has a class now.
      ...(person?.classTeacher && !taught.has(person.classTeacher.toUpperCase()) ? [person.classTeacher] : [])
    ]
  }));
  return [...people, ...posts.map((post) => cardOfPost(post, taught))].sort((a, b) => rank(a) - rank(b) || Boolean(a.vacant) - Boolean(b.vacant) || a.displayName.localeCompare(b.displayName));
}

/** The timetable that belongs to a person: linked to the account, or printed with the same name. */
export function timetableOf(person, timetables) {
  return timetables.find((item) => item.teacherUid && item.teacherUid === person.id) || timetables.find((item) => sameName(item.teacherName, person.lessonName || person.displayName)) || null;
}

const published = (callback) =>
  combine(
    { saved: (next) => lms.subscribeTeacherTimetables(next, () => next([])), supplied: once(load('timetables.json', (data) => data.teachers)) },
    ({ saved, supplied }) => callback([...saved, ...supplied])
  );

export const staffDirectory = {
  subscribePeople: (callback) =>
    combine(
      {
        cards: (next) => lms.subscribeStaffCards(next, () => next([])),
        roster: (next) => staffAccounts.subscribeRoster((list) => (list.length ? next(list) : load('staff.json', (data) => data.people).then(next)), () => load('staff.json', (data) => data.people).then(next)),
        posts: (next) => staffAccounts.subscribePosts(next, () => next([])),
        photos: once(loadStaffPhotos()),
        classes: (next) => lms.subscribeClasses(next, () => next([]))
      },
      (values) => callback(mergeStaff(values))
    ),

  subscribeTimetables: published,

  /** Somebody's own timetable, also when the office imported it before the account existed. */
  subscribeTimetable: (actor, callback) => published((list) => callback(timetableOf({ id: actor.uid, displayName: actor.displayName }, list)))
};
