/**
 * Somebody leaves the school, somebody replaces them, or somebody new joins.
 *
 * The principal's office prepares a change as a draft (staffChanges, seen by the management only).
 * Publishing it changes everything that knows the person, in one go: the list of staff and with it
 * the staff page and the home page, the class, the timetables, the sign-in of who left and the
 * personal code of who comes. Marks and record sheets of earlier terms keep the name of who gave them.
 *
 * When somebody leaves, the office says what happens with the position (`post`): it waits for a replacement
 * ('vacant': staffPosts shows it to everybody), or the government removed it ('removed': only in staffChanges).
 *
 * What a new teacher takes over from the Teacher Hub (classes, marks, tasks) can only be handed over
 * when the new account exists: handOver runs by itself as soon as the principal opens the hub after that.
 */
import { collection, deleteDoc, doc, getDocs, onSnapshot, query, serverTimestamp, setDoc, where, writeBatch } from 'firebase/firestore';
import { db } from './firebase.js';
import { auditRecord, authRepository } from './authService.js';
import { accountOf, contentOf, designationsOf, staffAccounts } from './staffAccounts.js';
import { AWAITING, NOBODY, sameName } from './names.js';
import { asset } from '../utils/asset.js';
import { ROLES, headOf, rolesOf } from './roles.js';

export const KINDS = [
  { id: ROLES.TEACHER, label: 'Teacher' },
  { id: ROLES.HOSTEL, label: 'Hostel staff' },
  { id: 'office', label: 'Office or support staff' }
];
export const REASONS = ['Resigned', 'Retired', 'Transferred to another school', 'Contract ended', 'Passed away', 'Position removed by the government', 'Another reason'];
export const POSTS = [
  { id: 'vacant', icon: 'hourglass-medium', label: 'Awaiting a replacement', text: 'The position stays. The website shows it as open until you add the new person.' },
  { id: 'removed', icon: 'prohibit', label: 'Position removed', text: 'The government took this position away from the school. It is not there any more.' }
];
const STAFF_ROLES = [ROLES.TEACHER, ROLES.HOSTEL, ROLES.ADMIN, ROLES.PRINCIPAL];
/** Work that a new teacher can take over. */
const WORK = ['hubClasses', 'hubActivities', 'hubSchemes', 'hubAssess', 'hubMarks', 'hubSyllabi', 'testDates', 'recordSheets'];

const slug = (name) => String(name).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const docs = async (source) => (await getDocs(source)).docs.map((item) => ({ ...item.data(), id: item.id }));
const upper = (name) => String(name || '').trim().toUpperCase();
const first = (name) => String(name || '').replace(/^(Mr|Ms|Mrs|Miss|Dr)\.?\s+/i, '').split(/\s+/)[0];

async function commit(operations) {
  for (let index = 0; index < operations.length; index += 400) {
    const batch = writeBatch(db);
    operations.slice(index, index + 400).forEach((operation) => operation(batch));
    await batch.commit();
  }
}

/** Puts `to` in the place of `from` in the lessons of a class. Returns { days, hits }. */
export function renameLessons(days, from, to) {
  let hits = 0;
  const cellOf = (cell) => {
    if (!cell) return cell;
    const names = String(cell.teacherName || '').split(' & ');
    const mine = names.some((name) => sameName(name, from));
    const shared = (cell.options || []).some((option) => sameName(option.teacherName, from));
    if (!mine && !shared) return cell;
    hits += 1;
    return {
      ...cell,
      ...(mine ? { teacherName: names.map((name) => (sameName(name, from) ? to : name)).join(' & ') } : {}),
      ...(cell.options ? { options: cell.options.map((option) => (sameName(option.teacherName, from) ? { ...option, teacherName: to } : option)) } : {})
    };
  };
  const next = Object.fromEntries(Object.entries(days || {}).map(([day, cells]) => [day, Object.fromEntries(Object.entries(cells || {}).map(([period, cell]) => [period, cellOf(cell)]))]));
  return { days: next, hits };
}

/** What the list of staff keeps. Everybody can read it, so nothing private comes here. */
function publicRecord(person) {
  const designations = person.designations || [];
  const teaches = person.role === ROLES.TEACHER;
  return {
    name: person.name.trim(),
    role: person.role,
    designations,
    headOf: headOf(designations),
    department: person.department || headOf(designations)[0] || '',
    subjects: teaches ? person.subjects || [] : [],
    classTeacher: teaches ? person.classTeacher || '' : '',
    schoolEmail: (person.schoolEmail || '').trim().toLowerCase(),
    qualifications: (person.qualifications || '').trim(),
    bio: (person.bio || '').trim(),
    photo: person.photo || '',
    photoId: person.photoId || ''
  };
}

/** The person as they are now, kept with the change: for the list of who left, and to bring them back. */
function snapshotOf(person, account, rosterItem, classes) {
  return {
    rosterId: rosterItem?.id || '',
    uid: account?.uid || '',
    name: person.displayName,
    position: person.position || 'Teacher',
    department: person.department || '',
    subjects: person.subjects || [],
    photo: person.photo || person.photoURL || '',
    roster: rosterItem ? Object.fromEntries(Object.entries(rosterItem).filter(([key, value]) => key !== 'id' && value !== undefined)) : null,
    roles: account ? rolesOf(account) : [],
    designations: account?.designations || [],
    accountSubjects: account?.subjects || [],
    classes: classesOf(person, account, classes).map((item) => item.id),
    classNames: classesOf(person, account, classes).map((item) => item.name)
  };
}

const classesOf = (person, account, classes) => classes.filter((item) => (item.classTeacherUid ? item.classTeacherUid === account?.uid : sameName(item.classTeacherName, person.displayName ?? person.name)) || (!item.classTeacherUid && !item.classTeacherName && person.classes?.includes(item.name)));

/** The timetables as they are now: of the classes, of the teachers, and the printed ones that came with the website. */
export async function loadTimetables() {
  const [ofClasses, ofTeachers, supplied] = await Promise.all([
    docs(collection(db, 'timetables')),
    docs(collection(db, 'teacherTimetables')),
    fetch(asset('data/timetables.json')).then((response) => response.json()).then((data) => data.teachers || []).catch(() => [])
  ]);
  return { ofClasses, ofTeachers, supplied };
}

const ownTimetable = (who, timetables) => [...timetables.ofTeachers, ...timetables.supplied].find((item) => (who.uid && item.teacherUid === who.uid) || sameName(item.teacherName, who.name));
const lessonsIn = (timetable) => Object.values(timetable?.days || {}).reduce((sum, day) => sum + Object.values(day || {}).filter((cell) => cell?.subject || cell?.code).length, 0);

/** The class with this name; its teacher is set or taken away. */
function classOperations({ oldPerson, oldAccount, keep = [], name, uid = '', wanted, classes }) {
  const chosen = classes.find((item) => upper(item.name) === upper(wanted));
  const before = oldPerson ? [...new Set([...classesOf(oldPerson, oldAccount, classes), ...classes.filter((item) => keep.includes(item.id) && !item.classTeacherUid && !item.classTeacherName)])] : [];
  const set = (item, values) => (batch) => batch.update(doc(db, 'classes', item.id), { ...values, updatedAt: serverTimestamp() });
  return [
    ...before.filter((item) => item.id !== chosen?.id).map((item) => set(item, { classTeacherUid: '', classTeacherName: '' })),
    ...(chosen ? [set(chosen, { classTeacherUid: uid, classTeacherName: name })] : [])
  ];
}

/** The work that belongs to a position, whoever has it. */
export function placeOf(old) {
  const item = old.roster;
  return {
    role: item?.role || (old.roles?.includes(ROLES.HOSTEL) && !old.roles.includes(ROLES.TEACHER) ? ROLES.HOSTEL : ROLES.TEACHER),
    designations: old.designations?.length ? old.designations : item ? designationsOf(item) : [],
    department: old.department || '',
    subjects: old.subjects || [],
    classTeacher: old.classNames?.[0] || ''
  };
}

/** The name of the lessons while nobody has the position. Every position has its own, also two of the same subject. */
function labelFor(old, post, taken) {
  const about = old.subjects?.[0] || old.department || old.position || 'Teacher';
  for (const letter of ['', ...'BCDEFGHIJKLMNOPQRSTUVWXYZ']) {
    const label = `${post === 'removed' ? NOBODY : AWAITING} (${about}${letter && ` ${letter}`})`;
    if (!taken.some((other) => sameName(other, label))) return label;
  }
  throw new Error('There are too many open positions for this subject.');
}

/** What a position without a person looks like in the database: open for everybody to see, or gone. */
function postOperation(id, old, { post, label, advertised, closing }) {
  const { classTeacher, ...place } = placeOf(old);
  return (batch) =>
    post === 'vacant'
      ? batch.set(doc(db, 'staffPosts', id), { ...place, label, position: old.position || '', classes: old.classNames || [], advertised: Boolean(advertised), closing: (advertised && closing) || '', at: Date.now() })
      : batch.delete(doc(db, 'staffPosts', id));
}

/** The same lessons, another teacher: the own timetable and the timetables of the classes. `also`: another name the own timetable can still have. */
function timetableOperations({ from, also, to, uid = '', timetables }) {
  const operations = [];
  const own = ownTimetable(from, timetables) || (also && ownTimetable(also, timetables));
  if (own) {
    const { id, key, ...timetable } = own;
    const nextId = uid || `name-${slug(to)}`;
    operations.push((batch) => batch.set(doc(db, 'teacherTimetables', nextId), { kind: 'teacher', ...timetable, teacherUid: uid, teacherName: to, updatedAt: serverTimestamp() }));
    if (id && id !== nextId) operations.push((batch) => batch.delete(doc(db, 'teacherTimetables', id)));
  }
  timetables.ofClasses.forEach((item) => {
    const { days, hits } = renameLessons(item.days, from.name, to);
    if (hits) operations.push((batch) => batch.update(doc(db, 'timetables', item.id), { days, updatedAt: serverTimestamp() }));
  });
  return operations;
}

/** What publishing will do, in words, so that nothing comes as a surprise. */
export function effectsOf(change, { classes, users, board, timetables }) {
  const { old, person, post } = change;
  const name = person?.name?.trim() || 'The new person';
  const waiting = change.label || '';
  const list = [];
  const say = (icon, text, tone = '') => list.push({ icon, text, tone });
  say('users-three', old && person ? `The staff page, the home page and the department show ${name} instead of ${old.name}.` : person ? `The staff page, the home page and the department show ${name} as a new member of staff.` : post === 'vacant' ? `The staff page shows “${AWAITING}” in the place of ${old.name}, with the same subjects.` : `${old.name} disappears from the staff page, the home page and the department.${post === 'removed' ? ' The position too.' : ''}`);
  if (person?.role === ROLES.TEACHER && person.classTeacher) {
    const group = classes.find((item) => upper(item.name) === upper(person.classTeacher));
    const other = group?.classTeacherName && !(old && sameName(group.classTeacherName, old.name)) ? group.classTeacherName : '';
    if (group) say('chalkboard-teacher', `${name} becomes the class teacher of ${group.name}${other ? `, instead of ${other}` : ''}.`, other ? 'warn' : '');
    else say('chalkboard-teacher', `There is no class called ${person.classTeacher}. Make it under Classes & subjects first.`, 'warn');
  }
  const open = (old?.classNames || []).filter((item) => upper(item) !== upper(person?.classTeacher));
  if (open.length) say('chalkboard-teacher', `${open.join(' and ')} will have no class teacher.`, 'warn');
  if (old && timetables) {
    const own = ownTimetable(old, timetables);
    const groups = timetables.ofClasses.filter((item) => renameLessons(item.days, waiting || old.name, '').hits);
    const many = groups.length === 1 ? 'one class' : `${groups.length} classes`;
    if (person && (own || groups.length)) say('calendar-dots', `The timetable of ${old.name}${own ? ` (${lessonsIn(own)} lessons)` : ''} goes to ${name}${groups.length ? `, also in the timetables of ${groups.length === 1 ? 'one class' : `${groups.length} classes`}` : ''}.`);
    if (!person && groups.length && post === 'vacant') say('calendar-dots', `In the timetables of ${many} the lessons of ${old.name} say “${AWAITING}”. The new teacher gets exactly these lessons.`);
    if (!person && groups.length && post === 'removed') say('calendar-dots', `In the timetables of ${many} the lessons of ${old.name} say “${NOBODY}”. Give them to other teachers.`, 'warn');
  }
  const account = old?.uid && !change.leftId && users.find((user) => user.uid === old.uid);
  if (account) {
    const stays = rolesOf(account).includes(ROLES.PARENT);
    say('sign-in', stays ? `${old.name} cannot open the staff hubs and chats any more, but keeps the account as a parent.` : `The account of ${old.name} is closed: no sign-in, no messages, no live chat.`);
  } else if (old && !change.leftId) say('sign-in', `The personal code of ${old.name}, if there is one, stops working.`);
  if (person?.role && person.role !== 'office') say('envelope-simple', `${name} gets a personal code to make an own account. You can email it after publishing.`);
  if (old && board?.some((member) => sameName(member.name, old.name))) say('users-four', `${old.name} is also on the School board page. Change that under School board.`, 'warn');
  if (old) say('book-open-text', `Marks and record sheets of earlier terms keep the name of ${old.name}. They are never changed.`);
  return list;
}

/** What is missing before a change can be published. */
export function problemsOf(change) {
  const { person, old } = change;
  const list = [];
  if (old && !change.reason) list.push(`Choose why ${old.name} left.`);
  if (old && !person && !POSTS.some((item) => item.id === change.post)) list.push('Choose what happens with the position.');
  if (person) {
    const words = person.name.trim().replace(/^(Mr|Ms|Mrs|Miss|Dr)\.?\s+/i, '').split(/\s+/).filter(Boolean);
    if (words.length < 2) list.push('Type the name and the surname of the new person.');
    if (old && sameName(person.name, old.name)) list.push(`The new person has the same name as ${old.name}. Use “Correct the details” for a change of the same person.`);
    if (person.role === ROLES.TEACHER && !person.subjects.length && !person.designations.length) list.push('Choose at least one subject or position.');
    if (person.role === 'office' && !person.designations.length) list.push('Add the position, for example Secretary.');
    if (person.schoolEmail && !/^[a-z0-9][a-z0-9._-]*@okatanass\.com$/i.test(person.schoolEmail.trim())) list.push('The school email must end with @okatanass.com.');
    if (person.photo && !change.photoAgreed) list.push('Confirm that the person agrees with the photo on the public website.');
  }
  return list;
}

export const staffChanges = {
  subscribe: (callback, onError) =>
    onSnapshot(
      collection(db, 'staffChanges'),
      (snapshot) => callback(snapshot.docs.map((item) => ({ ...item.data(), id: item.id })).sort((a, b) => (b.at || 0) - (a.at || 0))),
      (error) => {
        console.error('Could not load the staff changes:', error);
        if (onError) onError(error);
      }
    ),

  /** person and account as on the page; for the first lines of a new draft. */
  snapshot: (person, account, rosterItem, classes) => snapshotOf(person, account, rosterItem, classes),

  async saveDraft({ id, ...change }, actor) {
    const target = id ? doc(db, 'staffChanges', id) : doc(collection(db, 'staffChanges'));
    await setDoc(target, { ...change, state: 'draft', at: Date.now(), byUid: actor.uid, byName: actor.displayName || '' });
    return target.id;
  },

  discard: (id) => deleteDoc(doc(db, 'staffChanges', id)),

  /** A list that was never loaded is empty: the website then shows its own file. Fill it first, or everybody else would disappear. */
  async fullRoster(roster, users) {
    if (roster.length) return roster;
    await staffAccounts.loadRoster([], users);
    return docs(collection(db, 'staffRoster'));
  },

  /** The large picture has its own document, so that the staff page loads quickly. */
  savePhoto: (id, image) => setDoc(doc(db, 'staffPhotos', id), { image, at: Date.now() }),

  /** Publishes a replacement, a new member of staff, or that somebody left. Returns the id in the list of the new person. */
  async publish(change, { users, roster: known, codes, classes }, actor) {
    const problem = problemsOf(change)[0];
    if (problem) throw new Error(problem);
    const { old, person } = change;
    const roster = await staffChanges.fullRoster(known, users);
    const timetables = old ? await loadTimetables() : null;
    const open = old ? (await docs(collection(db, 'staffChanges'))).filter((item) => item.state === 'published' && item.old && !item.person) : [];
    // The position that the new person fills. A draft can be older than the day somebody left.
    const left = open.find((item) => (change.leftId ? item.id === change.leftId : (old.rosterId && item.old.rosterId === old.rosterId) || (old.uid && item.old.uid === old.uid)));
    if (change.leftId && !left) throw new Error(`The position of ${old.name} is not open any more. Look under “Left the school”.`);
    if (left && !person) throw new Error(`${old.name} left the school already.`);
    const account = old?.uid ? users.find((user) => user.uid === old.uid) : null;
    const closing = account && !left && rolesOf(account).some((role) => STAFF_ROLES.includes(role));

    // First the door: whoever left cannot sign in any more, also if something later goes wrong.
    if (closing) {
      const rest = rolesOf(account).filter((role) => role === ROLES.PARENT);
      await authRepository.saveAccount(account, { roles: rest.length ? rest : [ROLES.DISABLED], designations: [], subjects: [] }, actor);
    }

    const operations = [];
    const changeRef = change.id ? doc(db, 'staffChanges', change.id) : doc(collection(db, 'staffChanges'));
    if (old && !left) {
      if (old.rosterId) {
        operations.push((batch) => batch.delete(doc(db, 'staffRoster', old.rosterId)), (batch) => batch.delete(doc(db, 'staffClaims', old.rosterId)));
        codes.filter((code) => code.personId === old.rosterId).forEach((code) => operations.push((batch) => batch.delete(doc(db, 'staffCodes', code.id))));
      }
    }

    let personId = '';
    const label = person || !old ? '' : labelFor(old, change.post, open.map((item) => item.label || ''));
    if (person) {
      const taken = new Set([...roster.map((item) => item.id), ...(old?.rosterId ? [old.rosterId] : [])]);
      const base = slug(person.name);
      personId = base;
      for (let number = 2; taken.has(personId); number += 1) personId = `${base}-${number}`;
      const record = publicRecord({ ...person, photoId: person.photo ? personId : '' });
      operations.push((batch) => batch.set(doc(db, 'staffRoster', personId), { ...record, uid: '', changeId: changeRef.id }));
      if (person.photo) operations.push((batch) => batch.set(doc(db, 'staffPhotos', personId), { image: change.photoLarge || person.photo, at: Date.now() }));
      operations.push(...classOperations({ oldPerson: old, oldAccount: old, keep: old?.classes, name: record.name, wanted: record.classTeacher, classes }));
      if (old) operations.push(...timetableOperations({ from: left?.label ? { name: left.label } : old, also: old, to: record.name, timetables }));
      if (left) operations.push((batch) => batch.delete(doc(db, 'staffPosts', left.id)));
    } else {
      operations.push(...classOperations({ oldPerson: old, oldAccount: old, name: '', wanted: '', classes }));
      operations.push(...timetableOperations({ from: old, to: label, timetables }));
      operations.push(postOperation(changeRef.id, old, { ...change, label }));
    }

    const { id, key, photoLarge, ...record } = change;
    operations.push((batch) =>
      batch.set(changeRef, {
        ...record,
        ...(person ? { person: { ...person, photo: '' } } : {}),
        leftId: '',
        label,
        post: person ? '' : change.post,
        state: 'published',
        personId,
        handOver: Boolean(old?.uid && person?.role === ROLES.TEACHER && change.handOver !== false),
        publishedAt: Date.now(),
        at: Date.now(),
        byUid: actor.uid,
        byName: actor.displayName || ''
      })
    );
    if (left && left.id !== changeRef.id) operations.push((batch) => batch.delete(doc(db, 'staffChanges', left.id)));
    const said = old && person ? `${person.name.trim()} replaces ${old.name}` : person ? `${person.name.trim()} is a new member of staff` : `${old.name} left the school. ${change.post === 'removed' ? 'The position was removed' : 'The position waits for a replacement'}`;
    operations.push((batch) => batch.set(doc(collection(db, 'auditLogs')), auditRecord(actor, 'staff.changed', said, { personId, targetUid: old?.uid || '' })));
    await commit(operations);
    return personId;
  },

  /** The position of somebody who left: open, advertised, removed, or there again. */
  async setPost(change, details, actor) {
    const { old } = change;
    const { post, advertised = false, closing = '', removedOn = '', removedRef = '' } = details;
    if (!POSTS.some((item) => item.id === post)) throw new Error('Choose what happens with the position.');
    const operations = [];
    let { label } = change;
    if (post !== change.post || !label) {
      const others = (await docs(collection(db, 'staffChanges'))).filter((item) => item.state === 'published' && !item.person && item.id !== change.id);
      label = labelFor(old, post, others.map((item) => item.label || ''));
      operations.push(...timetableOperations({ from: change.label ? { name: change.label } : old, also: old, to: label, timetables: await loadTimetables() }));
    }
    operations.push(postOperation(change.id, old, { post, label, advertised, closing }));
    operations.push((batch) => batch.update(doc(db, 'staffChanges', change.id), { post, label, advertised: post === 'vacant' && advertised, closing: post === 'vacant' && advertised ? closing : '', removedOn: post === 'removed' ? removedOn : '', removedRef: post === 'removed' ? removedRef.trim() : '', postAt: Date.now() }));
    const what = (old.position || 'Teacher').split(' — ')[0];
    operations.push((batch) => batch.set(doc(collection(db, 'auditLogs')), auditRecord(actor, 'staff.position', post === 'removed' ? `The position of ${old.name} (${what}) was removed` : `The position of ${old.name} (${what}) waits for a replacement${advertised ? ' and is advertised' : ''}`, { changeId: change.id, post })));
    await commit(operations);
  },

  /** Corrects the details of somebody who works here: in the list, in the account and everywhere their name stands. */
  async edit({ person: before, rosterItem, account, form, photoLarge }, { users, roster: known, codes, classes }, actor) {
    await staffChanges.fullRoster(known, users);
    const name = form.name.trim();
    if (!name) throw new Error('Type the name.');
    const photoId = form.photo ? (photoLarge ? rosterItem?.id || account?.uid || before.id : form.photoId || '') : '';
    const record = publicRecord({ ...form, photoId });
    const operations = [];
    const renamed = !sameName(name, before.displayName) || name !== before.displayName;
    if (photoLarge) await staffChanges.savePhoto(photoId, photoLarge);

    if (account) {
      await authRepository.saveAccount(account, { displayName: name, designations: record.designations, subjects: form.subjects || [], department: record.department }, actor);
      operations.push((batch) => batch.set(doc(db, 'staffProfiles', account.uid), { qualifications: record.qualifications, bio: record.bio, photo: record.photo, photoId, ...(record.photo ? { photoURL: record.photo } : {}), updatedAt: serverTimestamp() }, { merge: true }));
      if (record.photo) operations.push((batch) => batch.update(doc(db, 'users', account.uid), { photoURL: record.photo }));
    }
    const id = rosterItem?.id || (account ? '' : before.rosterId || before.id);
    if (id) {
      const next = { ...record, uid: account?.uid || rosterItem?.uid || '', changeId: rosterItem?.changeId || '' };
      operations.push((batch) => batch.set(doc(db, 'staffRoster', id), next));
      const code = codes.find((item) => item.personId === id);
      if (code && next.role !== 'office') operations.push((batch) => batch.set(doc(db, 'staffCodes', code.id), contentOf({ ...next, id }), { merge: true }));
      if (code && next.role === 'office') operations.push((batch) => batch.delete(doc(db, 'staffCodes', code.id)));
    }
    const had = classesOf(before, account, classes);
    if (form.role === ROLES.TEACHER && (renamed || !had.some((item) => upper(item.name) === upper(form.classTeacher)) || had.length !== (form.classTeacher ? 1 : 0))) {
      if (had.length < 2) operations.push(...classOperations({ oldPerson: before, oldAccount: account, name, uid: account?.uid || '', wanted: form.classTeacher, classes }));
      // Somebody with several classes keeps them; only the name is corrected.
      else operations.push(...had.map((item) => (batch) => batch.update(doc(db, 'classes', item.id), { classTeacherName: name })));
    }
    if (renamed) operations.push(...timetableOperations({ from: { name: before.displayName, uid: account?.uid }, to: name, uid: account?.uid || '', timetables: await loadTimetables() }));
    operations.push((batch) => batch.set(doc(collection(db, 'auditLogs')), auditRecord(actor, 'staff.details', `Details of ${name} corrected`, { personId: id, targetUid: account?.uid || '' })));
    await commit(operations);
  },

  /** Somebody who left is at the school again, or it was a mistake. */
  async bringBack(change, { users, roster: known, classes }, actor) {
    const { old } = change;
    await staffChanges.fullRoster(known, users);
    const operations = [];
    if (old.roster && old.rosterId) operations.push((batch) => batch.set(doc(db, 'staffRoster', old.rosterId), old.roster));
    const account = old.uid && users.find((user) => user.uid === old.uid);
    if (account) await authRepository.saveAccount(account, { roles: old.roles, designations: old.designations, subjects: old.accountSubjects }, actor);
    classes.filter((item) => old.classes?.includes(item.id) && !item.classTeacherName && !item.classTeacherUid).forEach((item) => operations.push((batch) => batch.update(doc(db, 'classes', item.id), { classTeacherUid: old.uid || '', classTeacherName: old.name })));
    if (!change.person) {
      if (change.label) operations.push(...timetableOperations({ from: { name: change.label }, also: old, to: old.name, uid: old.uid || '', timetables: await loadTimetables() }));
      operations.push((batch) => batch.delete(doc(db, 'staffPosts', change.id)));
    }
    operations.push((batch) => batch.delete(doc(db, 'staffChanges', change.id)));
    operations.push((batch) => batch.set(doc(collection(db, 'auditLogs')), auditRecord(actor, 'staff.changed', `${old.name} is a member of staff again`, { targetUid: old.uid || '' })));
    await commit(operations);
  },

  /** Classes, marks and tasks of who left go to the new account. */
  async handOver(change, uid, actor) {
    const from = change.old.uid;
    const name = change.person.name.trim();
    const operations = [];
    for (const place of WORK) {
      (await getDocs(query(collection(db, place), where('owner', '==', from)))).docs.forEach((item) => operations.push((batch) => batch.update(item.ref, { owner: uid })));
    }
    const count = operations.length;
    for (const activity of (await getDocs(query(collection(db, 'activities'), where('teacherId', '==', from)))).docs) {
      operations.push((batch) => batch.update(activity.ref, { teacherId: uid, teacherName: name }));
      (await getDocs(collection(activity.ref, 'submissions'))).docs.forEach((item) => operations.push((batch) => batch.update(item.ref, { teacherId: uid })));
    }
    operations.push((batch) => batch.update(doc(db, 'staffChanges', change.id), { handOver: false, handedOverAt: Date.now(), handedOver: operations.length - 1 }));
    operations.push((batch) => batch.set(doc(collection(db, 'auditLogs')), auditRecord(actor, 'staff.handed_over', `The classes, marks and tasks of ${change.old.name} were handed to ${name}`, { targetUid: uid, count })));
    await commit(operations);
  }
};

/** Changes whose new teacher has an account now and still waits for the work of who left. */
export const readyToHandOver = (changes, roster, users) =>
  changes
    .filter((change) => change.state === 'published' && change.handOver && change.old?.uid)
    .map((change) => {
      const person = roster.find((item) => item.id === change.personId);
      const account = person && accountOf(person, users);
      return account && account.uid !== change.old.uid ? { change, uid: account.uid } : null;
    })
    .filter(Boolean);

export { designationsOf, first as firstName };
