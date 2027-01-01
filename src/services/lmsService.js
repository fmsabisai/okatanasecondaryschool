/**
 * Learning Management System data repository.
 *
 * Every screen in the application reads and writes school data through the
 * `lms` object exported at the bottom of this file and never imports Firebase
 * directly. Two interchangeable implementations exist:
 *
 *   createFirebaseLmsRepository()  Cloud Firestore (this file; no Cloud Storage on the free plan)
 *   createRestLmsRepository()      Node.js REST API on Hostinger (rest/restLmsRepository.js)
 *
 * Both return the same method names, argument shapes and plain JavaScript
 * results (timestamps are converted to epoch milliseconds), so switching
 * VITE_DATA_BACKEND from "firebase" to "rest" requires no component changes.
 *
 * Subscription methods take (callback, onError) and return an unsubscribe function.
 */

import {
  collection,
  collectionGroup,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  where,
  orderBy,
  limit,
  writeBatch,
  serverTimestamp,
  setDoc,
  updateDoc,
  deleteDoc,
  addDoc,
  arrayUnion,
  arrayRemove,
  deleteField,
  getCountFromServer,
  Timestamp
} from 'firebase/firestore';
import { db, DATA_BACKEND } from './firebase.js';
import { compressImage, isValidLink } from '../utils/media.js';
import { createRestLmsRepository } from './rest/restLmsRepository.js';

// ---------------------------------------------------------------------------
// Constants shared by every implementation
// ---------------------------------------------------------------------------

export const ACTIVITY_TYPES = ['Topic task', 'Topic test', 'Test', 'Project', 'Investigation', 'Practical', 'Assignment', 'Homework', 'Examination'];
export const TERMS = [1, 2, 3];
export const ATTENDANCE_STATUSES = ['present', 'absent', 'late', 'excused'];
export const WEEK_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
export const SUBJECTS = [
  'Mathematics',
  'English',
  'Oshindonga',
  'Physics',
  'Chemistry',
  'Biology',
  'Life Science',
  'Geography',
  'History',
  'Agriculture',
  'Accounting',
  'Entrepreneurship',
  'Computer Science',
  'Fashion and Fabrics',
  'Home Economics',
  'Technical Studies',
  'Technical Drawing',
  'Woodwork',
  'Metalwork',
  'Physical Science',
  'Development Studies',
  'Life Skills',
  'Physical Education',
  'Arts',
  'Religious and Moral Education',
  'Reading'
];

// Categories for knowledge entries. The Hostel and Extra-Curricular pages are built from
// the hostel*, sports, stem and culture categories; every category feeds the AI assistant.
export const KNOWLEDGE_CATEGORIES = [
  { id: 'about', label: 'About the school' },
  { id: 'contact', label: 'Contact details' },
  { id: 'leadership', label: 'Leadership' },
  { id: 'academics', label: 'Academics and subjects' },
  { id: 'admissions', label: 'Admissions' },
  { id: 'achievements', label: 'Achievements' },
  { id: 'hostel', label: 'Hostel overview' },
  { id: 'hostel-routine', label: 'Hostel daily routine' },
  { id: 'hostel-guidelines', label: 'Boarding guidelines' },
  { id: 'sports', label: 'Sports' },
  { id: 'stem', label: 'STEM clubs' },
  { id: 'culture', label: 'Debate, culture and clubs' },
  { id: 'calendar', label: 'School calendar' },
  { id: 'portal', label: 'Using the portal' }
];

export function currentSchoolTerm(date = new Date()) {
  // Namibian public schools run three terms: roughly January to April, May to August,
  // and September to December.
  const month = date.getMonth() + 1;
  if (month <= 4) return 1;
  if (month <= 8) return 2;
  return 3;
}

/**
 * The school's timetable day for a date. Okatana runs a rotating cycle (Day 1 to Day 7)
 * on school days, Monday to Friday. config/schoolCycle stores the cycle's day labels and
 * one known point (anchorDate was anchorDay); counting school days from there gives any
 * other day. Returns the day label, or null at weekends or when no cycle is set up.
 * Timetables that use weekday names simply return the weekday.
 */
export function cycleDayFor(date, cycle) {
  const weekday = date.getDay();
  if (weekday === 0 || weekday === 6) return null;
  const dayOrder = (cycle && cycle.dayOrder) || [];
  if (!dayOrder.length || dayOrder.every((day) => WEEK_DAYS.includes(day))) {
    return WEEK_DAYS[weekday - 1];
  }
  if (!cycle.anchorDate || !dayOrder.includes(cycle.anchorDay)) return null;
  const [year, month, day] = cycle.anchorDate.split('-').map(Number);
  const anchor = new Date(year, month - 1, day);
  const target = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const step = target >= anchor ? 1 : -1;
  let schoolDays = 0;
  const cursor = new Date(anchor);
  let guard = 0;
  while (cursor.getTime() !== target.getTime() && guard < 2000) {
    cursor.setDate(cursor.getDate() + step);
    const cursorDay = cursor.getDay();
    if (cursorDay !== 0 && cursorDay !== 6) schoolDays += step;
    guard += 1;
  }
  const length = dayOrder.length;
  const index = (((dayOrder.indexOf(cycle.anchorDay) + schoolDays) % length) + length) % length;
  return dayOrder[index];
}

export function percentageOf(mark, maxMark) {
  if (mark === '' || mark === null || mark === undefined) {
    return null;
  }
  const numericMark = Number(mark);
  const numericMax = Number(maxMark);
  if (!Number.isFinite(numericMark) || !Number.isFinite(numericMax) || numericMax <= 0) {
    return null;
  }
  return Math.round((numericMark / numericMax) * 1000) / 10;
}

export function symbolForPercentage(percentage) {
  // Namibian NSSCO-style grade symbols.
  if (percentage === null || percentage === undefined) return '—';
  if (percentage >= 80) return 'A*';
  if (percentage >= 70) return 'A';
  if (percentage >= 60) return 'B';
  if (percentage >= 50) return 'C';
  if (percentage >= 40) return 'D';
  if (percentage >= 30) return 'E';
  if (percentage >= 20) return 'F';
  if (percentage >= 10) return 'G';
  return 'U';
}

export function validateMark(mark, maxMark) {
  if (mark === '' || mark === null || mark === undefined) {
    return 'Enter a mark or mark the learner absent.';
  }
  const numericMark = Number(mark);
  if (!Number.isFinite(numericMark)) {
    return 'The mark must be a number.';
  }
  if (numericMark < 0) {
    return 'The mark cannot be negative.';
  }
  if (numericMark > Number(maxMark)) {
    return `The mark cannot be more than the maximum of ${maxMark}.`;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Subject groups (split classes and electives)
// ---------------------------------------------------------------------------
//
// Learners can be allocated the subjects they take: learners/{uid}.subjects holds the
// subject names and learners/{uid}.subjectIds the matching subject group ids such as
// "g8-agriculture" (Grade 8 Agriculture) or "g12-physics" (AS Physics).
//
// An activity is given either to a whole class (audience "class", classId = the class)
// or to a subject group (audience "subject", subjectId = the group). A subject group
// activity reaches only learners whose subjectIds contain that id, whatever their class,
// so four 8A learners taking Agriculture with 8C all receive the Grade 8 Agriculture task.
// Its classId is "subject:<subjectId>" so every screen that groups work by classId keeps working.

export const SUBJECT_GROUP_PREFIX = 'subject:';
export const GRADES = [8, 9, 10, 11, 12];

function slug(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function gradeLabel(grade) {
  return Number(grade) === 12 ? 'AS level' : `Grade ${grade}`;
}

/** "g8-agriculture" for Grade 8 Agriculture. */
export function subjectGroupId(grade, subject) {
  return `g${Number(grade)}-${slug(subject)}`;
}

/** "Grade 8 Agriculture" or "AS level Physics". */
export function subjectGroupLabel(grade, subject) {
  return `${gradeLabel(grade)} ${subject}`;
}

/** The classId stored on a subject group activity. */
export function subjectGroupClassId(subjectId) {
  return `${SUBJECT_GROUP_PREFIX}${subjectId}`;
}

export function isSubjectGroupClassId(classId) {
  return String(classId || '').startsWith(SUBJECT_GROUP_PREFIX);
}

/** Subject group ids for a learner in `grade` taking `subjects`. */
export function subjectIdsFor(grade, subjects) {
  if (!grade) return [];
  return [...new Set((subjects || []).map((subject) => subjectGroupId(grade, subject)))];
}

/**
 * Whether an activity is meant for this learner: a class activity reaches every learner
 * in the class; a subject group activity reaches only learners allocated that group.
 */
export function activityReachesLearner(activity, learner) {
  if (!activity || !learner) return false;
  if (activity.audience === 'subject') {
    return (learner.subjectIds || []).includes(activity.subjectId);
  }
  return activity.classId === learner.classId;
}

// ---------------------------------------------------------------------------
// Firestore helpers
// ---------------------------------------------------------------------------

function normalize(value) {
  if (value instanceof Timestamp) {
    return value.toMillis();
  }
  if (Array.isArray(value)) {
    return value.map(normalize);
  }
  if (value && typeof value === 'object' && value.constructor === Object) {
    const result = {};
    for (const [key, inner] of Object.entries(value)) {
      result[key] = normalize(inner);
    }
    return result;
  }
  return value;
}

function docToPlain(snapshot) {
  return { id: snapshot.id, ...normalize(snapshot.data({ serverTimestamps: 'estimate' })) };
}

function listenQuery(firestoreQuery, callback, onError) {
  return onSnapshot(
    firestoreQuery,
    (snapshot) => callback(snapshot.docs.map(docToPlain)),
    (error) => {
      console.error('Live query failed:', error);
      if (onError) onError(error);
    }
  );
}

function listenDocument(documentRef, callback, onError) {
  return onSnapshot(
    documentRef,
    (snapshot) => callback(snapshot.exists() ? docToPlain(snapshot) : null),
    (error) => {
      console.error('Live document failed:', error);
      if (onError) onError(error);
    }
  );
}

function byNewest(field) {
  return (a, b) => (b[field] || 0) - (a[field] || 0);
}

function auditEntry(actor, type, summary, details = {}) {
  return {
    type,
    summary,
    details,
    actorUid: actor.uid,
    actorName: actor.displayName || actor.email || 'Unknown user',
    actorRole: actor.role || '',
    createdAt: serverTimestamp()
  };
}

function chunk(items, size) {
  const chunks = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}

// ---------------------------------------------------------------------------
// Firebase implementation
// ---------------------------------------------------------------------------

// Public LRC card fields derived from the portfolios a learner holds.
function lrcPublicFields(portfolios) {
  const labels = portfolios.map((portfolio) => {
    const suffix = portfolio.gender === 'female' ? ' (Girls)' : portfolio.gender === 'male' ? ' (Boys)' : '';
    return `${portfolio.title}${suffix}`;
  });
  return {
    portfolios: labels,
    portfolioIds: portfolios.map((portfolio) => portfolio.id),
    executive: portfolios.some((portfolio) => portfolio.executive),
    sortOrder: portfolios.length ? Math.min(...portfolios.map((portfolio) => Number(portfolio.sortOrder ?? 999))) : 999,
    updatedAt: serverTimestamp()
  };
}

function lrcPublicRecord(learner, portfolios) {
  return {
    learnerUid: learner.id,
    name: learner.fullName,
    grade: learner.grade === 12 ? 'AS' : learner.grade || '',
    className: learner.className || '',
    gender: learner.gender || '',
    ...lrcPublicFields(portfolios)
  };
}

// Characters of base64 text per Firestore document when storing a timetable PDF (documents are limited to 1 MiB).
const PDF_CHUNK_CHARACTERS = 900000;

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      resolve(result.slice(result.indexOf(',') + 1));
    };
    reader.onerror = () => reject(new Error('The PDF could not be read from this device.'));
    reader.readAsDataURL(file);
  });
}

function base64ToBlob(base64, mimeType) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new Blob([bytes], { type: mimeType });
}

export function createFirebaseLmsRepository() {
  async function writeAudit(actor, type, summary, details) {
    await addDoc(collection(db, 'auditLogs'), auditEntry(actor, type, summary, details));
  }

  // No Cloud Storage: photos are compressed into the Firestore document that uses them.
  async function preparePhoto(file, preset, onProgress) {
    if (onProgress) onProgress(10);
    const result = await compressImage(file, preset);
    if (onProgress) onProgress(100);
    return result;
  }

  return {
    backend: 'firebase',

    // ----- Files -----

    preparePhoto,

    uploadStaffPhoto(staffUid, file, onProgress) {
      return preparePhoto(file, 'avatar', onProgress);
    },

    uploadPublicMedia(folder, file, onProgress) {
      const presets = { gallery: 'gallery', hostel: 'gallery', hero: 'hero', lrc: 'avatar' };
      if (!presets[folder]) {
        return Promise.reject(new Error(`Unknown media folder "${folder}".`));
      }
      return preparePhoto(file, presets[folder], onProgress);
    },

    uploadLiveUpdateMedia(file, onProgress) {
      return preparePhoto(file, 'update', onProgress);
    },

    // ----- Audit trail -----

    writeAudit,

    subscribeAuditLogs(callback, onError, maxEntries = 150) {
      return listenQuery(
        query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(maxEntries)),
        callback,
        onError
      );
    },

    // ----- Classes -----

    subscribeClasses(callback, onError) {
      return listenQuery(collection(db, 'classes'), (classes) => {
        callback(classes.sort((a, b) => (a.grade - b.grade) || String(a.name).localeCompare(String(b.name))));
      }, onError);
    },

    async saveClass(classRecord, actor) {
      const classId = classRecord.id || `grade${classRecord.grade}-${String(classRecord.name).toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
      const batch = writeBatch(db);
      batch.set(
        doc(db, 'classes', classId),
        {
          name: classRecord.name,
          grade: Number(classRecord.grade),
          classTeacherUid: classRecord.classTeacherUid || '',
          classTeacherName: classRecord.classTeacherName || '',
          room: classRecord.room || '',
          updatedAt: serverTimestamp()
        },
        { merge: true }
      );
      batch.set(
        doc(collection(db, 'auditLogs')),
        auditEntry(actor, 'class.saved', `Class ${classRecord.name} saved`, { classId })
      );
      await batch.commit();
      return classId;
    },

    async deleteClass(classId, actor) {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'classes', classId));
      batch.set(doc(collection(db, 'auditLogs')), auditEntry(actor, 'class.deleted', `Class ${classId} deleted`, { classId }));
      await batch.commit();
    },

    // ----- Timetables -----

    subscribeTimetable(classId, callback, onError) {
      return listenDocument(doc(db, 'timetables', classId), callback, onError);
    },

    async saveTimetable(classId, timetable, actor) {
      const batch = writeBatch(db);
      batch.set(doc(db, 'timetables', classId), {
        classId,
        className: timetable.className || '',
        dayOrder: timetable.dayOrder || WEEK_DAYS,
        periods: timetable.periods,
        days: timetable.days,
        source: timetable.source ? { ...timetable.source, editedAfterImport: true } : { type: 'manual' },
        updatedAt: serverTimestamp(),
        updatedByUid: actor.uid,
        updatedByName: actor.displayName || actor.email
      });
      batch.set(
        doc(collection(db, 'auditLogs')),
        auditEntry(actor, 'timetable.saved', `Timetable for ${timetable.className || classId} updated`, { classId })
      );
      await batch.commit();
    },

    /**
     * Publishes timetables read from a PDF (see services/timetableParser.js).
     *
     * The free Firebase plan has no Cloud Storage, so the original PDF is kept in
     * Firestore: timetableImports/{importId} holds its details and
     * timetableImports/{importId}/chunks/{index} its contents as base64 text in pieces
     * below the 1 MB document limit.
     *
     *   classTimetables    [{ classId, className, dayOrder, periods, days, pageNumber }] replace timetables/{classId}
     *   teacherTimetables  [{ key, teacherUid, teacherName, dayOrder, periods, days, pageNumber }] replace teacherTimetables/{key}
     *   legend             the subject code legend used, saved to config/timetableCodes
     *   dayOrder           the cycle's day labels (Day 1 ... Day 7), saved to config/schoolCycle
     */
    async importTimetables({ file, classTimetables = [], teacherTimetables = [], legend, dayOrder, actor, onProgress }) {
      if (!file) throw new Error('Choose the timetable PDF first.');
      if (classTimetables.length === 0 && teacherTimetables.length === 0) throw new Error('Choose at least one timetable to publish.');
      const classIds = classTimetables.map((timetable) => timetable.classId);
      if (classIds.some((classId) => !classId)) throw new Error('Choose the class for every class timetable you are publishing.');
      if (new Set(classIds).size !== classIds.length) throw new Error('Two timetables are set to the same class. Each class can have one timetable.');

      const base64 = await fileToBase64(file);
      const pieces = [];
      for (let index = 0; index < base64.length; index += PDF_CHUNK_CHARACTERS) {
        pieces.push(base64.slice(index, index + PDF_CHUNK_CHARACTERS));
      }
      const importRef = doc(collection(db, 'timetableImports'));
      const totalSteps = pieces.length + 2;
      let step = 0;
      const advance = () => {
        step += 1;
        if (onProgress) onProgress(Math.round((step / totalSteps) * 100));
      };
      const fileName = file.name || 'timetable.pdf';

      await setDoc(importRef, {
        fileName,
        size: file.size || 0,
        mimeType: 'application/pdf',
        chunkCount: pieces.length,
        complete: false,
        classIds,
        classNames: classTimetables.map((timetable) => timetable.className || ''),
        teacherNames: teacherTimetables.map((timetable) => timetable.teacherName || ''),
        uploadedByUid: actor.uid,
        uploadedByName: actor.displayName || actor.email,
        createdAt: serverTimestamp()
      });
      advance();
      for (const [index, data] of pieces.entries()) {
        await setDoc(doc(db, 'timetableImports', importRef.id, 'chunks', String(index).padStart(3, '0')), { index, data });
        advance();
      }

      const source = (pageNumber) => ({ type: 'pdf', importId: importRef.id, fileName, pageNumber: Number(pageNumber) || null, editedAfterImport: false });
      const operations = [];
      classTimetables.forEach((timetable) => {
        operations.push((batch) =>
          batch.set(doc(db, 'timetables', timetable.classId), {
            classId: timetable.classId,
            className: timetable.className || '',
            dayOrder: timetable.dayOrder || WEEK_DAYS,
            periods: timetable.periods,
            days: timetable.days,
            source: source(timetable.pageNumber),
            updatedAt: serverTimestamp(),
            updatedByUid: actor.uid,
            updatedByName: actor.displayName || actor.email
          })
        );
      });
      teacherTimetables.forEach((timetable) => {
        operations.push((batch) =>
          batch.set(doc(db, 'teacherTimetables', timetable.key), {
            kind: 'teacher',
            teacherUid: timetable.teacherUid || '',
            teacherName: timetable.teacherName,
            dayOrder: timetable.dayOrder,
            periods: timetable.periods,
            days: timetable.days,
            source: source(timetable.pageNumber),
            updatedAt: serverTimestamp(),
            updatedByUid: actor.uid,
            updatedByName: actor.displayName || actor.email
          })
        );
      });
      if (legend) {
        operations.push((batch) => batch.set(doc(db, 'config', 'timetableCodes'), { codes: legend, updatedAt: serverTimestamp(), updatedByName: actor.displayName || actor.email }, { merge: true }));
      }
      if (dayOrder && dayOrder.length) {
        operations.push((batch) => batch.set(doc(db, 'config', 'schoolCycle'), { dayOrder, updatedAt: serverTimestamp() }, { merge: true }));
      }
      operations.push((batch) => batch.update(importRef, { complete: true }));
      operations.push((batch) =>
        batch.set(
          doc(collection(db, 'auditLogs')),
          auditEntry(actor, 'timetable.imported', `Timetables imported from ${fileName}: ${classTimetables.length} class and ${teacherTimetables.length} teacher timetable(s)`, {
            importId: importRef.id,
            classIds
          })
        )
      );
      for (const group of chunk(operations, 400)) {
        const batch = writeBatch(db);
        group.forEach((operation) => operation(batch));
        await batch.commit();
      }
      advance();
      return importRef.id;
    },

    subscribeTeacherTimetables(callback, onError) {
      return listenQuery(collection(db, 'teacherTimetables'), callback, onError);
    },

    subscribeSchoolCycle(callback, onError) {
      return listenDocument(doc(db, 'config', 'schoolCycle'), callback, onError);
    },

    /** Records which cycle day today is ("Today is Day 4"), from which every other date is counted. */
    async saveSchoolCycle({ dayOrder, anchorDate, anchorDay }, actor) {
      const batch = writeBatch(db);
      batch.set(
        doc(db, 'config', 'schoolCycle'),
        { dayOrder, anchorDate, anchorDay, updatedAt: serverTimestamp(), updatedByName: actor.displayName || actor.email },
        { merge: true }
      );
      batch.set(doc(collection(db, 'auditLogs')), auditEntry(actor, 'timetable.cycle', `Timetable cycle set: ${anchorDate} is ${anchorDay}`, { anchorDate, anchorDay }));
      await batch.commit();
    },

    subscribeTimetableCodes(callback, onError) {
      return listenDocument(doc(db, 'config', 'timetableCodes'), callback, onError);
    },

    /** Rebuilds an imported timetable PDF. Returns { blob, fileName }. */
    async downloadTimetablePdf(importId) {
      const importSnapshot = await getDoc(doc(db, 'timetableImports', importId));
      if (!importSnapshot.exists()) throw new Error('The original PDF is no longer available.');
      const details = importSnapshot.data();
      const chunkSnapshot = await getDocs(query(collection(db, 'timetableImports', importId, 'chunks'), orderBy('index')));
      if (chunkSnapshot.size !== details.chunkCount) throw new Error('The original PDF was not stored completely. Import it again.');
      const base64 = chunkSnapshot.docs.map((chunkDoc) => chunkDoc.data().data).join('');
      return { blob: base64ToBlob(base64, 'application/pdf'), fileName: details.fileName || 'timetable.pdf' };
    },

    subscribeTimetableImports(callback, onError) {
      return listenQuery(query(collection(db, 'timetableImports'), orderBy('createdAt', 'desc'), limit(20)), callback, onError);
    },

    // ----- Learners -----

    subscribeAllLearners(callback, onError) {
      return listenQuery(collection(db, 'learners'), (learners) => {
        callback(learners.sort((a, b) => String(a.fullName).localeCompare(String(b.fullName))));
      }, onError);
    },

    /** One learner's own record (the document id is the learner's account id). */
    subscribeLearner(learnerUid, callback, onError) {
      return listenDocument(doc(db, 'learners', learnerUid), callback, onError);
    },

    /** The children linked to a parent or guardian account. */
    subscribeLearnersForGuardian(guardianUid, callback, onError) {
      return listenQuery(query(collection(db, 'learners'), where('guardianUids', 'array-contains', guardianUid)), callback, onError);
    },

    async saveLearner(learnerUid, data, actor) {
      const batch = writeBatch(db);
      batch.set(doc(db, 'learners', learnerUid), { ...data, updatedAt: serverTimestamp() }, { merge: true });
      batch.set(
        doc(collection(db, 'auditLogs')),
        auditEntry(actor, 'learner.saved', `Learner record for ${data.fullName || learnerUid} updated`, { learnerUid })
      );
      await batch.commit();
    },

    /**
     * Learners of a class, or of a subject group when classId is "subject:<subjectId>"
     * (the classId stored on subject group activities).
     */
    subscribeLearnersByClass(classId, callback, onError) {
      if (isSubjectGroupClassId(classId)) {
        return this.subscribeLearnersBySubject(classId.slice(SUBJECT_GROUP_PREFIX.length), callback, onError);
      }
      return listenQuery(query(collection(db, 'learners'), where('classId', '==', classId)), (learners) => {
        callback(learners.sort((a, b) => String(a.fullName).localeCompare(String(b.fullName))));
      }, onError);
    },

    /** Learners allocated a subject group, from any class (array-contains query). */
    subscribeLearnersBySubject(subjectId, callback, onError) {
      return listenQuery(query(collection(db, 'learners'), where('subjectIds', 'array-contains', subjectId)), (learners) => {
        callback(learners.sort((a, b) => String(a.className).localeCompare(String(b.className)) || String(a.fullName).localeCompare(String(b.fullName))));
      }, onError);
    },

    /** The learners an activity is given to: its subject group, or its whole class. */
    subscribeLearnersForActivity(activity, callback, onError) {
      if (activity.audience === 'subject') {
        return this.subscribeLearnersBySubject(activity.subjectId, callback, onError);
      }
      return this.subscribeLearnersByClass(activity.classId, callback, onError);
    },

    /** Sets the subjects one learner takes. subjectIds are derived from the learner's grade. */
    async saveLearnerSubjects(learner, subjects, actor) {
      const cleanSubjects = [...new Set((subjects || []).filter(Boolean))].sort();
      const grade = Number(learner.grade) || null;
      if (cleanSubjects.length && !grade) throw new Error(`Put ${learner.fullName} in a class before allocating subjects.`);
      const batch = writeBatch(db);
      batch.update(doc(db, 'learners', learner.id), {
        subjects: cleanSubjects,
        subjectIds: subjectIdsFor(grade, cleanSubjects),
        updatedAt: serverTimestamp()
      });
      batch.set(
        doc(collection(db, 'auditLogs')),
        auditEntry(actor, 'learner.subjects', `Subject groups for ${learner.fullName} set to ${cleanSubjects.length ? cleanSubjects.join(', ') : 'none'}`, {
          learnerUid: learner.id,
          subjects: cleanSubjects
        })
      );
      await batch.commit();
    },

    /**
     * Saves one subject group, for example Grade 8 Agriculture. Teachers do this for the
     * subjects they teach.
     *   addLearners / removeLearners  individual learners from any class of the grade
     *   classesOn / classesOff        classes where every learner takes the subject (the A or
     *                                 B class); classes/{id}.subjects records it so that
     *                                 learners added to the class later get it too
     */
    async setSubjectGroupMembers({ grade, subject, addLearners = [], removeLearners = [], classesOn = [], classesOff = [] }, actor) {
      const subjectId = subjectGroupId(grade, subject);
      const operations = [];
      addLearners.forEach((learner) => {
        const subjects = [...(learner.subjects || []).filter((item) => item !== subject), subject].sort();
        operations.push((batch) =>
          batch.update(doc(db, 'learners', learner.id), { subjects, subjectIds: subjectIdsFor(learner.grade || grade, subjects), updatedAt: serverTimestamp() })
        );
      });
      removeLearners.forEach((learner) => {
        const subjects = (learner.subjects || []).filter((item) => item !== subject).sort();
        operations.push((batch) =>
          batch.update(doc(db, 'learners', learner.id), { subjects, subjectIds: subjectIdsFor(learner.grade || grade, subjects), updatedAt: serverTimestamp() })
        );
      });
      classesOn.forEach((classRecord) => {
        operations.push((batch) => batch.update(doc(db, 'classes', classRecord.id), { subjects: arrayUnion(subject), updatedAt: serverTimestamp() }));
      });
      classesOff.forEach((classRecord) => {
        operations.push((batch) => batch.update(doc(db, 'classes', classRecord.id), { subjects: arrayRemove(subject), updatedAt: serverTimestamp() }));
      });
      for (const group of chunk(operations, 400)) {
        const batch = writeBatch(db);
        group.forEach((operation) => operation(batch));
        await batch.commit();
      }
      const classText = [
        classesOn.length ? `whole class: ${classesOn.map((item) => item.name).join(', ')}` : '',
        classesOff.length ? `no longer whole class: ${classesOff.map((item) => item.name).join(', ')}` : ''
      ]
        .filter(Boolean)
        .join('; ');
      await writeAudit(
        actor,
        'learner.subjects',
        `${subjectGroupLabel(grade, subject)}: ${addLearners.length} learner(s) added, ${removeLearners.length} removed${classText ? ` (${classText})` : ''}`,
        { subjectId, added: addLearners.map((learner) => learner.id), removed: removeLearners.map((learner) => learner.id) }
      );
    },

    // ----- Activities -----

    subscribeTeacherActivities(teacherUid, callback, onError) {
      return listenQuery(query(collection(db, 'activities'), where('teacherId', '==', teacherUid)), (activities) => {
        callback(activities.sort(byNewest('createdAt')));
      }, onError);
    },

    subscribeClassActivities(classId, callback, onError) {
      return listenQuery(query(collection(db, 'activities'), where('classId', '==', classId)), (activities) => {
        callback(activities.sort(byNewest('createdAt')));
      }, onError);
    },

    /**
     * Every activity meant for one learner, live: the class's activities for subjects the
     * learner takes, plus the activities of each subject group the learner belongs to.
     */
    subscribeLearnerActivities(learner, callback, onError) {
      const byClass = new Map();
      const bySubject = new Map();
      let classReady = !learner.classId;
      const subjectIds = learner.subjectIds || [];
      const groups = chunk(subjectIds, 30);
      const readyGroups = new Set();
      const emit = () => {
        if (!classReady || readyGroups.size < groups.length) return;
        const merged = new Map([...byClass, ...bySubject]);
        callback([...merged.values()].filter((activity) => activityReachesLearner(activity, learner)).sort(byNewest('createdAt')));
      };
      const unsubscribers = [];
      if (learner.classId) {
        unsubscribers.push(
          listenQuery(query(collection(db, 'activities'), where('classId', '==', learner.classId)), (activities) => {
            byClass.clear();
            activities.forEach((activity) => byClass.set(activity.id, activity));
            classReady = true;
            emit();
          }, onError)
        );
      }
      groups.forEach((group, index) => {
        unsubscribers.push(
          listenQuery(query(collection(db, 'activities'), where('subjectId', 'in', group)), (activities) => {
            [...bySubject.keys()].forEach((id) => {
              if (group.includes(bySubject.get(id).subjectId)) bySubject.delete(id);
            });
            activities.forEach((activity) => bySubject.set(activity.id, activity));
            readyGroups.add(index);
            emit();
          }, onError)
        );
      });
      if (!learner.classId && groups.length === 0) callback([]);
      return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
    },

    subscribeAllActivities(callback, onError, maxEntries = 300) {
      return listenQuery(
        query(collection(db, 'activities'), orderBy('createdAt', 'desc'), limit(maxEntries)),
        callback,
        onError
      );
    },

    subscribeActivity(activityId, callback, onError) {
      return listenDocument(doc(db, 'activities', activityId), callback, onError);
    },

    async createActivity(activity, actor) {
      const activityRef = doc(collection(db, 'activities'));
      const attachmentUrl = (activity.attachmentUrl || '').trim();
      if (attachmentUrl && !isValidLink(attachmentUrl)) {
        throw new Error('The attachment must be a full web link starting with https:// (for example a Google Drive share link).');
      }
      const audience = activity.audience === 'subject' ? 'subject' : 'class';
      let subjectId = '';
      let grade = Number(activity.grade) || null;
      if (audience === 'subject') {
        if (!grade) throw new Error('Choose the grade of the subject group.');
        subjectId = subjectGroupId(grade, activity.subject);
      }
      const record = {
        title: activity.title.trim(),
        description: (activity.description || '').trim(),
        subject: activity.subject,
        audience,
        subjectId,
        grade,
        classId: audience === 'subject' ? subjectGroupClassId(subjectId) : activity.classId,
        className: audience === 'subject' ? subjectGroupLabel(grade, activity.subject) : activity.className || '',
        type: activity.type,
        term: Number(activity.term),
        year: Number(activity.year),
        maxMark: Number(activity.maxMark),
        dueDate: activity.dueDate ? Timestamp.fromMillis(Number(activity.dueDate)) : null,
        mode: activity.mode === 'online' ? 'online' : 'manual',
        attachmentUrl,
        attachmentName: attachmentUrl ? (activity.attachmentName || '').trim() || 'Task file' : '',
        teacherId: actor.uid,
        teacherName: actor.displayName || actor.email,
        status: 'open',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };
      const batch = writeBatch(db);
      batch.set(activityRef, record);
      batch.set(
        doc(collection(db, 'auditLogs')),
        auditEntry(actor, 'activity.created', `${record.type} "${record.title}" created for ${record.className} ${record.subject}`, {
          activityId: activityRef.id,
          classId: record.classId,
          subject: record.subject
        })
      );
      await batch.commit();
      return activityRef.id;
    },

    async updateActivity(activityId, changes, actor) {
      const update = { ...changes, updatedAt: serverTimestamp() };
      if (Object.prototype.hasOwnProperty.call(changes, 'dueDate')) {
        update.dueDate = changes.dueDate ? Timestamp.fromMillis(Number(changes.dueDate)) : null;
      }
      if (Object.prototype.hasOwnProperty.call(changes, 'maxMark')) {
        update.maxMark = Number(changes.maxMark);
      }
      const batch = writeBatch(db);
      batch.update(doc(db, 'activities', activityId), update);
      batch.set(
        doc(collection(db, 'auditLogs')),
        auditEntry(actor, 'activity.updated', `Activity ${changes.title || activityId} updated`, {
          activityId,
          fields: Object.keys(changes)
        })
      );
      await batch.commit();
    },

    async deleteActivity(activity, actor) {
      const gradesSnapshot = await getDocs(collection(db, 'activities', activity.id, 'grades'));
      const submissionsSnapshot = await getDocs(collection(db, 'activities', activity.id, 'submissions'));
      const learnerIds = gradesSnapshot.docs.map((gradeDoc) => gradeDoc.id);

      const operations = [];
      gradesSnapshot.docs.forEach((gradeDoc) => operations.push((batch) => batch.delete(gradeDoc.ref)));
      submissionsSnapshot.docs.forEach((submissionDoc) => operations.push((batch) => batch.delete(submissionDoc.ref)));
      learnerIds.forEach((learnerUid) =>
        operations.push((batch) => batch.delete(doc(db, 'learners', learnerUid, 'testSeriesLog', activity.id)))
      );

      for (const group of chunk(operations, 450)) {
        const batch = writeBatch(db);
        group.forEach((operation) => operation(batch));
        await batch.commit();
      }

      const finalBatch = writeBatch(db);
      finalBatch.delete(doc(db, 'activities', activity.id));
      finalBatch.set(
        doc(collection(db, 'auditLogs')),
        auditEntry(actor, 'activity.deleted', `${activity.type} "${activity.title}" deleted with ${learnerIds.length} recorded marks`, {
          activityId: activity.id,
          classId: activity.classId,
          subject: activity.subject
        })
      );
      await finalBatch.commit();
    },

    // ----- Grades and the learner test series log -----

    subscribeActivityGrades(activityId, callback, onError) {
      return listenQuery(collection(db, 'activities', activityId, 'grades'), callback, onError);
    },

    subscribeLearnerGrade(activityId, learnerUid, callback, onError) {
      return listenDocument(doc(db, 'activities', activityId, 'grades', learnerUid), callback, onError);
    },

    subscribeTestSeriesLog(learnerUid, callback, onError) {
      // Families see a mark only after the principal has approved it (released). The rules
      // demand the same, so a query without this condition is refused.
      return listenQuery(query(collection(db, 'learners', learnerUid, 'testSeriesLog'), where('released', '==', true)), (entries) => {
        callback(entries.sort((a, b) => (a.year - b.year) || (a.term - b.term) || ((a.recordedAt || 0) - (b.recordedAt || 0))));
      }, onError);
    },

    /**
     * Records or changes one learner's mark for one activity.
     *
     * A single atomic batch writes:
     *   1. activities/{activityId}/grades/{learnerUid}       the gradebook cell
     *   2. learners/{learnerUid}/testSeriesLog/{activityId}  the learner's ledger
     *   3. activities/{activityId}/submissions/{learnerUid}  status "graded" (online tasks)
     *   4. auditLogs/{auto}                                  the principal's audit trail
     *   5. activities/{activityId}                           lastGradedAt for activity feeds
     *
     * The mark is not released: the teacher and the principal see it at once, the learner
     * and the parents only after the principal approves it (approveActivityMarks).
     */
    async recordGrade({ activity, learner, mark, absent = false, feedback = '', actor }) {
      if (!absent) {
        const problem = validateMark(mark, activity.maxMark);
        if (problem) throw new Error(problem);
      }
      // The principal's own marks need nobody else's approval: the families see them at once.
      const released = (actor.roles || [actor.role]).includes('principal') && activity.teacherId === actor.uid;
      const numericMark = absent ? null : Number(mark);
      const percentage = absent ? null : percentageOf(numericMark, activity.maxMark);

      const gradeRef = doc(db, 'activities', activity.id, 'grades', learner.uid);
      const submissionRef = doc(db, 'activities', activity.id, 'submissions', learner.uid);
      const [previousGrade, submission] = await Promise.all([
        getDoc(gradeRef),
        activity.mode === 'online' ? getDoc(submissionRef) : Promise.resolve(null)
      ]);
      const previous = previousGrade.exists() ? previousGrade.data() : null;

      const gradeRecord = {
        learnerUid: learner.uid,
        learnerName: learner.fullName || learner.displayName || '',
        mark: numericMark,
        absent: Boolean(absent),
        percentage,
        symbol: symbolForPercentage(percentage),
        feedback: feedback.trim(),
        maxMark: Number(activity.maxMark),
        teacherId: actor.uid,
        teacherName: actor.displayName || actor.email,
        released,
        ...(released ? { releasedAt: serverTimestamp() } : {}),
        updatedAt: serverTimestamp()
      };

      const logRecord = {
        activityId: activity.id,
        learnerUid: learner.uid,
        learnerName: gradeRecord.learnerName,
        classId: activity.classId,
        className: activity.className || '',
        subject: activity.subject,
        title: activity.title,
        type: activity.type,
        term: Number(activity.term),
        year: Number(activity.year),
        mark: numericMark,
        maxMark: Number(activity.maxMark),
        absent: Boolean(absent),
        percentage,
        symbol: gradeRecord.symbol,
        feedback: gradeRecord.feedback,
        teacherId: actor.uid,
        teacherName: gradeRecord.teacherName,
        released,
        ...(released ? { releasedAt: serverTimestamp() } : {}),
        recordedAt: serverTimestamp()
      };

      const markText = absent ? 'ABSENT' : `${numericMark}/${activity.maxMark}`;
      const previousText = previous ? (previous.absent ? 'ABSENT' : `${previous.mark}/${previous.maxMark}`) : null;
      const summary = previous
        ? `${gradeRecord.learnerName}: ${activity.subject} "${activity.title}" changed from ${previousText} to ${markText}`
        : `${gradeRecord.learnerName}: ${activity.subject} "${activity.title}" recorded as ${markText}`;

      const batch = writeBatch(db);
      batch.set(gradeRef, gradeRecord);
      batch.set(doc(db, 'learners', learner.uid, 'testSeriesLog', activity.id), logRecord);
      if (submission && submission.exists()) {
        batch.update(submissionRef, {
          status: 'graded',
          gradedAt: serverTimestamp(),
          released,
          // the learner can open this document, so the mark is added when it is approved
          ...(released ? { mark: numericMark, maxMark: gradeRecord.maxMark, feedback: gradeRecord.feedback } : { mark: deleteField(), feedback: deleteField() })
        });
      }
      batch.update(doc(db, 'activities', activity.id), { lastGradedAt: serverTimestamp(), ...(released ? { releasedAt: serverTimestamp(), reviewNote: '' } : {}) });
      batch.set(
        doc(collection(db, 'auditLogs')),
        auditEntry(actor, previous ? 'grade.changed' : 'grade.recorded', summary, {
          activityId: activity.id,
          learnerUid: learner.uid,
          classId: activity.classId,
          subject: activity.subject,
          previousMark: previous ? previous.mark : null,
          newMark: numericMark,
          absent: Boolean(absent)
        })
      );
      await batch.commit();
    },

    /**
     * Saves a whole class list of marks typed into the manual grade entry sheet.
     * Entries: [{ learner, mark, absent, feedback }]. Unchanged rows should be filtered out by the caller.
     */
    async recordGradesBulk({ activity, entries, actor }) {
      for (const entry of entries) {
        if (!entry.absent) {
          const problem = validateMark(entry.mark, activity.maxMark);
          if (problem) throw new Error(`${entry.learner.fullName}: ${problem}`);
        }
      }
      const repository = this;
      for (const group of chunk(entries, 20)) {
        await Promise.all(
          group.map((entry) =>
            repository.recordGrade({
              activity,
              learner: entry.learner,
              mark: entry.mark,
              absent: entry.absent,
              feedback: entry.feedback || '',
              actor
            })
          )
        );
      }
    },

    // ----- Approval by the principal -----

    /**
     * Releases the marks of an activity to the learners and their parents. `shown` is the list
     * the principal looked at; when a teacher changed a mark in the meantime nothing is released.
     */
    async approveActivityMarks(activity, shown, actor) {
      const fresh = (await getDocs(collection(db, 'activities', activity.id, 'grades'))).docs.map(docToPlain);
      const sign = (list) => JSON.stringify(list.map((grade) => [grade.id, grade.mark, grade.absent, grade.feedback]).sort());
      if (sign(fresh) !== sign(shown)) throw new Error('A mark was changed while you were looking. Check the list again, then approve.');
      const waiting = fresh.filter((grade) => grade.released !== true);
      const handedIn = new Set(
        activity.mode === 'online' ? (await getDocs(collection(db, 'activities', activity.id, 'submissions'))).docs.map((item) => item.id) : []
      );
      for (const group of chunk(waiting, 120)) {
        const batch = writeBatch(db);
        group.forEach((grade) => {
          batch.update(doc(db, 'activities', activity.id, 'grades', grade.id), { released: true, releasedAt: serverTimestamp() });
          batch.update(doc(db, 'learners', grade.id, 'testSeriesLog', activity.id), { released: true, releasedAt: serverTimestamp() });
          if (handedIn.has(grade.id)) {
            batch.update(doc(db, 'activities', activity.id, 'submissions', grade.id), {
              status: 'graded',
              released: true,
              mark: grade.mark,
              maxMark: grade.maxMark,
              feedback: grade.feedback || ''
            });
          }
        });
        await batch.commit();
      }
      const last = writeBatch(db);
      last.update(doc(db, 'activities', activity.id), { releasedAt: serverTimestamp(), reviewNote: '' });
      last.set(
        doc(collection(db, 'auditLogs')),
        auditEntry(actor, 'marks.approved', `${activity.subject} "${activity.title}" (${activity.className}): ${waiting.length} marks approved`, { activityId: activity.id })
      );
      await last.commit();
      return waiting.length;
    },

    /** Sends the marks back to the teacher with a note. They come up again when the teacher changes a mark. */
    async returnActivityMarks(activity, note, actor) {
      const batch = writeBatch(db);
      batch.update(doc(db, 'activities', activity.id), { reviewNote: note, reviewedAt: serverTimestamp() });
      batch.set(
        doc(collection(db, 'auditLogs')),
        auditEntry(actor, 'marks.returned', `${activity.subject} "${activity.title}" (${activity.className}) sent back to ${activity.teacherName}: ${note}`, { activityId: activity.id })
      );
      await batch.commit();
    },

    /** Record sheets of Teacher Hub that wait for the principal. */
    subscribeWaitingSheets(callback, onError) {
      return listenQuery(query(collection(db, 'recordSheets'), where('state', '==', 'submitted')), callback, onError);
    },

    /** Terms of Teacher Hub that the principal approved for this learner. */
    subscribeTermReports(learnerUid, callback, onError) {
      return listenQuery(
        collection(db, 'learners', learnerUid, 'reports'),
        (list) => callback(list.sort((a, b) => b.year - a.year || a.term - b.term || String(a.subject).localeCompare(String(b.subject)))),
        onError
      );
    },

    /** Dates of coming tests from the assessment plans of the learner's teachers. */
    subscribeTestDates(learner, callback, onError) {
      const audiences = [learner.classId, ...(learner.subjectIds || []).map((id) => SUBJECT_GROUP_PREFIX + id)].filter(Boolean).slice(0, 30);
      if (!audiences.length) {
        callback([]);
        return () => {};
      }
      return listenQuery(
        query(collection(db, 'testDates'), where('audience', 'in', audiences)),
        (plans) => callback(plans.flatMap((plan) => (plan.items || []).map((item) => ({ ...item, id: `${plan.id}-${item.title}-${item.date}`, subject: plan.subject, teacherName: plan.teacherName }))).sort((a, b) => a.date.localeCompare(b.date))),
        onError
      );
    },

    /** For the principal: what each teacher has prepared in Teacher Hub this year. */
    /** The classes and record sheets of the departments somebody is head of. */
    async getDepartmentOverview(departments, year) {
      const load = async (name) =>
        (await Promise.all(departments.map(async (item) => (await getDocs(query(collection(db, name), where('department', '==', item)))).docs.map(docToPlain)))).flat().filter((item) => item.year === year);
      const [classes, sheets] = await Promise.all(['hubClasses', 'recordSheets'].map(load));
      return { classes, sheets };
    },

    async getTeachingOverview(year) {
      const count = async (name, owner) => (await getCountFromServer(query(collection(db, name), where('owner', '==', owner)))).data().count;
      const [classes, sheets] = await Promise.all(
        ['hubClasses', 'recordSheets'].map(async (name) => (await getDocs(query(collection(db, name), where('year', '==', year)))).docs.map(docToPlain))
      );
      const owners = [...new Set(classes.map((item) => item.owner))];
      const counts = Object.fromEntries(
        await Promise.all(owners.map(async (owner) => [owner, { schemes: await count('hubSchemes', owner), activities: await count('hubActivities', owner), assess: await count('hubAssess', owner) }]))
      );
      return { classes, sheets, counts };
    },

    // ----- Hostel -----

    subscribeHostelRooms(callback, onError) {
      return listenQuery(collection(db, 'hostelRooms'), (rooms) => callback(rooms.sort((a, b) => String(a.name).localeCompare(String(b.name), 'en', { numeric: true }))), onError);
    },

    async saveHostelRoom({ id, name, side, beds, note = '' }, actor) {
      const roomRef = id ? doc(db, 'hostelRooms', id) : doc(collection(db, 'hostelRooms'));
      await setDoc(roomRef, { name: name.trim(), side, beds: Number(beds), note: note.trim(), updatedAt: serverTimestamp(), updatedByUid: actor.uid, updatedByName: actor.displayName || '' });
      return roomRef.id;
    },

    async deleteHostelRoom(roomId) {
      await deleteDoc(doc(db, 'hostelRooms', roomId));
    },

    /** Every bed that is taken: the document id is the learner, so nobody can have two beds. */
    subscribeHostelBeds(callback, onError) {
      return listenQuery(collection(db, 'hostelBeds'), callback, onError);
    },

    subscribeHostelBed(learnerUid, callback, onError) {
      return listenDocument(doc(db, 'hostelBeds', learnerUid), callback, onError);
    },

    async setHostelBed(learner, room, bed, actor) {
      const bedRef = doc(db, 'hostelBeds', learner.id);
      if (!room) {
        await deleteDoc(bedRef);
        return;
      }
      await setDoc(bedRef, { learnerName: learner.fullName, className: learner.className || '', roomId: room.id, roomName: room.name, bed: Number(bed), updatedAt: serverTimestamp(), updatedByUid: actor.uid });
    },

    /** Roll calls from a date on (YYYY-MM-DD). One document for each roll call, id date_time. */
    subscribeRollCalls(fromDate, callback, onError) {
      return listenQuery(query(collection(db, 'hostelRollCalls'), where('date', '>=', fromDate)), (list) => callback(list.sort((a, b) => b.id.localeCompare(a.id))), onError);
    },

    async saveRollCall({ date, time, records, note = '' }, actor) {
      await setDoc(doc(db, 'hostelRollCalls', `${date}_${time}`), { date, time, records, note: note.trim(), takenByUid: actor.uid, takenByName: actor.displayName || '', takenAt: serverTimestamp() });
    },

    /** Leave of boarders: all of it for the hostel staff, or for a family (familyUid) only its own. */
    subscribeHostelLeave({ familyUid = '' }, callback, onError) {
      const source = familyUid ? query(collection(db, 'hostelLeave'), where('familyUids', 'array-contains', familyUid)) : query(collection(db, 'hostelLeave'), where('to', '>=', `${new Date().getFullYear()}-01-01`));
      return listenQuery(source, (list) => callback(list.sort((a, b) => String(b.from).localeCompare(String(a.from)))), onError);
    },

    async requestHostelLeave({ learner, from, to, reason, collectedBy, phone = '', state = 'requested' }, actor) {
      const leaveRef = await addDoc(collection(db, 'hostelLeave'), {
        learnerUid: learner.id,
        learnerName: learner.fullName,
        className: learner.className || '',
        familyUids: [...new Set([...(learner.guardianUids || []), learner.id])],
        from,
        to,
        reason: reason.trim(),
        collectedBy: collectedBy.trim(),
        phone: phone.trim(),
        state,
        note: '',
        requestedByUid: actor.uid,
        requestedByName: actor.displayName || '',
        ...(state === 'approved' ? { decidedByUid: actor.uid, decidedByName: actor.displayName || '' } : {}),
        createdAt: serverTimestamp()
      });
      return leaveRef.id;
    },

    /** state: approved, refused, out (left the hostel), back, cancelled */
    async updateHostelLeave(leave, state, note, actor) {
      const change = { state, updatedAt: serverTimestamp() };
      if (note !== undefined && note !== null) change.note = note;
      if (state === 'approved' || state === 'refused') Object.assign(change, { decidedByUid: actor.uid, decidedByName: actor.displayName || '' });
      if (state === 'out') Object.assign(change, { outAt: serverTimestamp(), outByName: actor.displayName || '' });
      if (state === 'back') Object.assign(change, { backAt: serverTimestamp(), backByName: actor.displayName || '' });
      await updateDoc(doc(db, 'hostelLeave', leave.id), change);
    },

    subscribeHostelIncidents(callback, onError) {
      return listenQuery(query(collection(db, 'hostelIncidents'), where('date', '>=', `${new Date().getFullYear() - 1}-01-01`)), (list) => callback(list.sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0))), onError);
    },

    async saveHostelIncident({ id, ...incident }, actor) {
      const incidentRef = id ? doc(db, 'hostelIncidents', id) : doc(collection(db, 'hostelIncidents'));
      await setDoc(
        incidentRef,
        { ...incident, updatedAt: serverTimestamp(), updatedByName: actor.displayName || '', ...(id ? {} : { createdAt: serverTimestamp(), reportedByUid: actor.uid, reportedByName: actor.displayName || '' }) },
        { merge: true }
      );
    },

    /** The duty roster of one week; the document id is the date of its Monday. */
    subscribeDutyWeek(monday, callback, onError) {
      return listenDocument(doc(db, 'hostelDuty', monday), callback, onError);
    },

    async saveDutyWeek(monday, days, actor) {
      await setDoc(doc(db, 'hostelDuty', monday), { days, updatedAt: serverTimestamp(), updatedByUid: actor.uid, updatedByName: actor.displayName || '' });
    },

    // ----- Online submissions -----

    subscribeActivitySubmissions(activityId, callback, onError) {
      return listenQuery(collection(db, 'activities', activityId, 'submissions'), callback, onError);
    },

    subscribeMySubmission(activityId, learnerUid, callback, onError) {
      return listenDocument(doc(db, 'activities', activityId, 'submissions', learnerUid), callback, onError);
    },

    /**
     * Saves a learner's submission. Work is handed in as text, a link (Google Drive,
     * OneDrive, a website) and/or up to three photos of written work, which are
     * compressed into the submission document.
     */
    async submitTask({ activity, learner, text, linkUrl = '', photos = [], keepPhotos = [], onProgress }) {
      const link = (linkUrl || '').trim();
      if (link && !isValidLink(link)) {
        throw new Error('The link must be a full web address starting with https://');
      }
      if (keepPhotos.length + photos.length > 3) {
        throw new Error('You can attach at most three photos.');
      }
      const compressed = [];
      for (let index = 0; index < photos.length; index += 1) {
        const photo = await compressImage(photos[index], 'submission');
        compressed.push(photo.url);
        if (onProgress) onProgress(Math.round(((index + 1) / photos.length) * 100));
      }
      const allPhotos = [...keepPhotos, ...compressed];
      if (!(text || '').trim() && !link && allPhotos.length === 0) {
        throw new Error('Write your answer, paste a link or add a photo of your work.');
      }
      const now = Date.now();
      await setDoc(doc(db, 'activities', activity.id, 'submissions', learner.uid), {
        activityId: activity.id,
        activityTitle: activity.title,
        subject: activity.subject,
        classId: activity.classId,
        className: activity.className || '',
        audience: activity.audience || 'class',
        subjectId: activity.subjectId || '',
        teacherId: activity.teacherId,
        learnerUid: learner.uid,
        learnerName: learner.fullName || learner.displayName || '',
        text: (text || '').trim(),
        linkUrl: link,
        photos: allPhotos,
        late: Boolean(activity.dueDate && now > activity.dueDate),
        status: 'submitted',
        submittedAt: serverTimestamp()
      });
    },

    subscribeTeacherPendingSubmissions(teacherUid, callback, onError) {
      return listenQuery(
        query(collectionGroup(db, 'submissions'), where('teacherId', '==', teacherUid), where('status', '==', 'submitted')),
        (submissions) => callback(submissions.sort((a, b) => (a.submittedAt || 0) - (b.submittedAt || 0))),
        onError
      );
    },

    subscribeAllPendingSubmissions(callback, onError) {
      return listenQuery(
        query(collectionGroup(db, 'submissions'), where('status', '==', 'submitted')),
        callback,
        onError
      );
    },

    // ----- Attendance -----

    async saveAttendance({ classId, className, date, records, actor }) {
      for (const group of chunk(records, 400)) {
        const batch = writeBatch(db);
        group.forEach((record) => {
          batch.set(doc(db, 'learners', record.learnerUid, 'attendance', date), {
            date,
            classId,
            className: className || '',
            learnerUid: record.learnerUid,
            learnerName: record.learnerName,
            status: record.status,
            note: record.note || '',
            markedByUid: actor.uid,
            markedByName: actor.displayName || actor.email,
            markedAt: serverTimestamp()
          });
        });
        await batch.commit();
      }
      const counts = records.reduce((totals, record) => {
        totals[record.status] = (totals[record.status] || 0) + 1;
        return totals;
      }, {});
      await writeAudit(actor, 'attendance.saved', `Attendance for ${className || classId} on ${date} saved`, {
        classId,
        date,
        counts
      });
    },

    subscribeAttendance(learnerUid, callback, onError) {
      return listenQuery(collection(db, 'learners', learnerUid, 'attendance'), (records) => {
        callback(records.sort((a, b) => String(b.date).localeCompare(String(a.date))));
      }, onError);
    },

    async getClassAttendance(learners, date) {
      const results = await Promise.all(
        learners.map(async (learner) => {
          const snapshot = await getDoc(doc(db, 'learners', learner.id, 'attendance', date));
          return [learner.id, snapshot.exists() ? snapshot.data().status : null];
        })
      );
      return Object.fromEntries(results);
    },

    // ----- Notices -----

    subscribePublicNotices(callback, onError, maxEntries = 30) {
      return listenQuery(
        query(collection(db, 'notices'), where('audience', '==', 'public'), orderBy('createdAt', 'desc'), limit(maxEntries)),
        callback,
        onError
      );
    },

    subscribeClassNotices(classId, callback, onError, maxEntries = 50) {
      return listenQuery(
        query(collection(db, 'notices'), where('classId', '==', classId), orderBy('createdAt', 'desc'), limit(maxEntries)),
        callback,
        onError
      );
    },

    subscribeAllNotices(callback, onError, maxEntries = 100) {
      return listenQuery(query(collection(db, 'notices'), orderBy('createdAt', 'desc'), limit(maxEntries)), callback, onError);
    },

    async createNotice(notice, actor) {
      const noticeRef = doc(collection(db, 'notices'));
      const audience = notice.audience === 'class' ? 'class' : 'public';
      const batch = writeBatch(db);
      batch.set(noticeRef, {
        title: notice.title.trim(),
        body: notice.body.trim(),
        audience,
        classId: audience === 'class' ? notice.classId : '',
        className: audience === 'class' ? notice.className || '' : '',
        category: notice.category || 'General',
        pinned: Boolean(notice.pinned),
        ticker: Boolean(notice.ticker),
        authorUid: actor.uid,
        authorName: actor.displayName || actor.email,
        authorRole: actor.role || '',
        createdAt: serverTimestamp()
      });
      batch.set(
        doc(collection(db, 'auditLogs')),
        auditEntry(
          actor,
          'notice.published',
          `Announcement "${notice.title.trim()}" published to ${audience === 'class' ? notice.className || notice.classId : 'the public notice board'}`,
          { noticeId: noticeRef.id, audience, classId: notice.classId || '' }
        )
      );
      await batch.commit();
      return noticeRef.id;
    },

    async deleteNotice(notice, actor) {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'notices', notice.id));
      batch.set(
        doc(collection(db, 'auditLogs')),
        auditEntry(actor, 'notice.deleted', `Announcement "${notice.title}" removed`, { noticeId: notice.id })
      );
      await batch.commit();
    },

    // ----- Live event broadcast feed -----

    subscribeLiveUpdates(callback, onError, maxEntries = 25) {
      return listenQuery(query(collection(db, 'liveUpdates'), orderBy('createdAt', 'desc'), limit(maxEntries)), callback, onError);
    },

    async postLiveUpdate(update, actor) {
      await addDoc(collection(db, 'liveUpdates'), {
        eventName: (update.eventName || '').trim(),
        text: update.text.trim(),
        mediaUrl: update.mediaUrl || '',
        authorUid: actor.uid,
        authorName: actor.displayName || actor.email,
        createdAt: serverTimestamp()
      });
    },

    async deleteLiveUpdate(updateId) {
      await deleteDoc(doc(db, 'liveUpdates', updateId));
    },

    // ----- Staff directory -----

    subscribeStaffProfiles(callback, onError) {
      return listenQuery(collection(db, 'staffProfiles'), (profiles) => {
        callback(
          profiles
            .filter((profile) => profile.visible !== false)
            .sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999) || String(a.displayName).localeCompare(String(b.displayName)))
        );
      }, onError);
    },

    /** Every card, also of people who are not shown, so that the staff page can leave them out. */
    subscribeStaffCards(callback, onError) {
      return listenQuery(collection(db, 'staffProfiles'), callback, onError);
    },

    subscribeStaffProfile(staffUid, callback, onError) {
      return listenDocument(doc(db, 'staffProfiles', staffUid), callback, onError);
    },

    async saveStaffProfile(staffUid, profile, actor) {
      const batch = writeBatch(db);
      batch.set(doc(db, 'staffProfiles', staffUid), { ...profile, updatedAt: serverTimestamp() }, { merge: true });
      batch.set(
        doc(collection(db, 'auditLogs')),
        auditEntry(actor, 'staff.profile_updated', `Staff profile for ${profile.displayName || staffUid} updated`, { staffUid })
      );
      await batch.commit();
    },

    // ----- Learner Representative Council -----

    subscribeLrc(callback, onError) {
      return listenQuery(collection(db, 'lrc'), (members) => {
        callback(members.sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999)));
      }, onError);
    },

    async saveLrcMember(member) {
      const memberRef = member.id ? doc(db, 'lrc', member.id) : doc(collection(db, 'lrc'));
      const { id, ...data } = member;
      await setDoc(memberRef, { ...data, sortOrder: Number(data.sortOrder ?? 999), updatedAt: serverTimestamp() }, { merge: true });
      return memberRef.id;
    },

    async deleteLrcMember(memberId) {
      await deleteDoc(doc(db, 'lrc', memberId));
    },

    // ----- LRC portfolios (gender-specific slots held by learner accounts) -----

    subscribeLrcPortfolios(callback, onError) {
      return listenQuery(collection(db, 'lrcPortfolios'), (portfolios) => {
        callback(
          portfolios.sort(
            (a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999) || String(a.title).localeCompare(String(b.title)) || String(a.gender).localeCompare(String(b.gender))
          )
        );
      }, onError);
    },

    /**
     * Creates or edits portfolio slots. With bothGenders, one slot is created for girls and one for boys
     * with the same title (for example "Sports Officer (Girls)" and "Sports Officer (Boys)").
     */
    async saveLrcPortfolio({ id, title, gender = 'any', executive = false, sortOrder = 100, description = '', bothGenders = false }, actor) {
      const cleanTitle = String(title || '').trim();
      if (!cleanTitle) throw new Error('Enter the portfolio title.');
      const base = { title: cleanTitle, executive: Boolean(executive), sortOrder: Number(sortOrder) || 100, description: description.trim(), updatedAt: serverTimestamp() };
      const batch = writeBatch(db);
      if (id) {
        batch.set(doc(db, 'lrcPortfolios', id), { ...base, gender }, { merge: true });
      } else {
        const genders = bothGenders ? ['female', 'male'] : [gender];
        genders.forEach((slotGender) => {
          batch.set(doc(collection(db, 'lrcPortfolios')), { ...base, gender: slotGender, holderUid: '', holderName: '', createdAt: serverTimestamp() });
        });
      }
      batch.set(
        doc(collection(db, 'auditLogs')),
        auditEntry(actor, 'lrc.portfolio_saved', `LRC portfolio "${cleanTitle}" ${id ? 'updated' : 'created'}${bothGenders ? ' for girls and boys' : ''}`, {})
      );
      await batch.commit();
    },

    async deleteLrcPortfolio(portfolio, allPortfolios, actor) {
      if (portfolio.holderUid) {
        await this.removeLrcPortfolio(portfolio.holderUid, portfolio.id, allPortfolios, actor);
      }
      const batch = writeBatch(db);
      batch.delete(doc(db, 'lrcPortfolios', portfolio.id));
      batch.set(doc(collection(db, 'auditLogs')), auditEntry(actor, 'lrc.portfolio_deleted', `LRC portfolio "${portfolio.title}" deleted`, {}));
      await batch.commit();
    },

    /**
     * Turns a learner's LRC membership on or off. Turning it off frees every portfolio the
     * learner held and removes them from the public LRC page.
     */
    async setLrcMembership(learner, isMember, allPortfolios, actor) {
      const batch = writeBatch(db);
      batch.update(doc(db, 'learners', learner.id), {
        lrcMember: Boolean(isMember),
        lrcPortfolioIds: isMember ? learner.lrcPortfolioIds || [] : [],
        updatedAt: serverTimestamp()
      });
      if (isMember) {
        batch.set(doc(db, 'lrc', learner.id), lrcPublicRecord(learner, allPortfolios.filter((portfolio) => portfolio.holderUid === learner.id)), { merge: true });
      } else {
        allPortfolios
          .filter((portfolio) => portfolio.holderUid === learner.id)
          .forEach((portfolio) => batch.update(doc(db, 'lrcPortfolios', portfolio.id), { holderUid: '', holderName: '' }));
        batch.delete(doc(db, 'lrc', learner.id));
      }
      batch.set(
        doc(collection(db, 'auditLogs')),
        auditEntry(actor, isMember ? 'lrc.member_added' : 'lrc.member_removed', `${learner.fullName} ${isMember ? 'selected for' : 'removed from'} the LRC`, { learnerUid: learner.id })
      );
      await batch.commit();
    },

    /**
     * Gives an LRC learner a portfolio. The portfolio's gender must match the learner's.
     * If someone else holds it, transfer=true moves it to this learner; otherwise an error explains who holds it.
     */
    async assignLrcPortfolio(learner, portfolioId, allPortfolios, actor, { transfer = false } = {}) {
      const portfolio = allPortfolios.find((item) => item.id === portfolioId);
      if (!portfolio) throw new Error('That portfolio no longer exists.');
      if (!learner.lrcMember) throw new Error(`Select ${learner.fullName} for the LRC first.`);
      if (portfolio.gender !== 'any' && portfolio.gender !== learner.gender) {
        throw new Error(
          learner.gender
            ? `"${portfolio.title}" in this slot is for ${portfolio.gender === 'female' ? 'girls' : 'boys'}. Choose the matching slot for ${learner.fullName}.`
            : `Record ${learner.fullName}'s gender on their account before giving a gender-specific portfolio.`
        );
      }
      if (portfolio.holderUid === learner.id) return;
      if (portfolio.holderUid && !transfer) {
        throw new Error(`"${portfolio.title}" is held by ${portfolio.holderName}. Choose “move it” to transfer it.`);
      }

      const batch = writeBatch(db);
      if (portfolio.holderUid) {
        const previousHolderPortfolios = allPortfolios.filter((item) => item.holderUid === portfolio.holderUid && item.id !== portfolio.id);
        batch.update(doc(db, 'learners', portfolio.holderUid), { lrcPortfolioIds: arrayRemove(portfolio.id) });
        batch.set(
          doc(db, 'lrc', portfolio.holderUid),
          lrcPublicFields(previousHolderPortfolios),
          { merge: true }
        );
      }
      const learnerPortfolios = [...allPortfolios.filter((item) => item.holderUid === learner.id), { ...portfolio, holderUid: learner.id }];
      batch.update(doc(db, 'lrcPortfolios', portfolio.id), { holderUid: learner.id, holderName: learner.fullName, holderGrade: learner.className || '' });
      batch.update(doc(db, 'learners', learner.id), { lrcPortfolioIds: arrayUnion(portfolio.id) });
      batch.set(doc(db, 'lrc', learner.id), lrcPublicRecord(learner, learnerPortfolios), { merge: true });
      batch.set(
        doc(collection(db, 'auditLogs')),
        auditEntry(
          actor,
          'lrc.portfolio_assigned',
          `${learner.fullName} given LRC portfolio "${portfolio.title}"${portfolio.holderUid ? ` (moved from ${portfolio.holderName})` : ''}`,
          { learnerUid: learner.id, portfolioId }
        )
      );
      await batch.commit();
    },

    async removeLrcPortfolio(learnerId, portfolioId, allPortfolios, actor) {
      const portfolio = allPortfolios.find((item) => item.id === portfolioId);
      const remaining = allPortfolios.filter((item) => item.holderUid === learnerId && item.id !== portfolioId);
      const batch = writeBatch(db);
      batch.update(doc(db, 'lrcPortfolios', portfolioId), { holderUid: '', holderName: '', holderGrade: '' });
      batch.update(doc(db, 'learners', learnerId), { lrcPortfolioIds: arrayRemove(portfolioId) });
      batch.set(doc(db, 'lrc', learnerId), lrcPublicFields(remaining), { merge: true });
      batch.set(
        doc(collection(db, 'auditLogs')),
        auditEntry(actor, 'lrc.portfolio_removed', `LRC portfolio "${portfolio ? portfolio.title : portfolioId}" removed from ${portfolio ? portfolio.holderName : 'learner'}`, {
          learnerUid: learnerId,
          portfolioId
        })
      );
      await batch.commit();
    },

    /** Photo and short message shown on the learner's public LRC card. */
    async saveLrcCard(learnerId, { photoURL, message }) {
      const update = { updatedAt: serverTimestamp() };
      if (photoURL !== undefined) update.photoURL = photoURL;
      if (message !== undefined) update.message = String(message).trim().slice(0, 240);
      await setDoc(doc(db, 'lrc', learnerId), update, { merge: true });
    },

    // ----- School board -----

    subscribeSchoolBoard(callback, onError) {
      return listenQuery(collection(db, 'schoolBoard'), (members) => {
        callback(members.sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999) || String(a.name).localeCompare(String(b.name))));
      }, onError);
    },

    async saveBoardMember(member, actor) {
      const name = String(member.name || '').trim();
      if (!name) throw new Error('Enter the board member\'s name.');
      if (!member.position) throw new Error('Choose the board position.');
      const memberRef = member.id ? doc(db, 'schoolBoard', member.id) : doc(collection(db, 'schoolBoard'));
      const batch = writeBatch(db);
      batch.set(
        memberRef,
        {
          name,
          title: String(member.title || '').trim(),
          position: member.position,
          constituency: member.constituency || '',
          termStart: member.termStart || '',
          termEnd: member.termEnd || '',
          bio: String(member.bio || '').trim(),
          email: String(member.email || '').trim(),
          showEmail: Boolean(member.showEmail),
          photoURL: member.photoURL || '',
          active: member.active !== false,
          sortOrder: Number(member.sortOrder ?? 100),
          updatedAt: serverTimestamp()
        },
        { merge: true }
      );
      batch.set(
        doc(collection(db, 'auditLogs')),
        auditEntry(actor, 'board.saved', `School board member ${name} (${member.position}) ${member.id ? 'updated' : 'added'}`, { memberId: memberRef.id })
      );
      await batch.commit();
      return memberRef.id;
    },

    async deleteBoardMember(member, actor) {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'schoolBoard', member.id));
      batch.set(doc(collection(db, 'auditLogs')), auditEntry(actor, 'board.deleted', `School board member ${member.name} removed`, { memberId: member.id }));
      await batch.commit();
    },

    // ----- Hero carousel -----

    subscribeHeroSlides(callback, onError) {
      return listenQuery(collection(db, 'heroSlides'), (slides) => {
        callback(slides.filter((slide) => slide.active !== false).sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999)));
      }, onError);
    },

    async saveHeroSlide(slide) {
      const slideRef = slide.id ? doc(db, 'heroSlides', slide.id) : doc(collection(db, 'heroSlides'));
      const { id, ...data } = slide;
      await setDoc(slideRef, { ...data, sortOrder: Number(data.sortOrder ?? 999), updatedAt: serverTimestamp() }, { merge: true });
      return slideRef.id;
    },

    async deleteHeroSlide(slideId) {
      await deleteDoc(doc(db, 'heroSlides', slideId));
    },

    // ----- Gallery -----

    subscribeGallery(callback, onError) {
      return listenQuery(query(collection(db, 'gallery'), orderBy('createdAt', 'desc'), limit(200)), callback, onError);
    },

    async addGalleryItem(item) {
      if (!isValidLink(item.url)) {
        throw new Error('Add a photo or a full link starting with https://');
      }
      const created = await addDoc(collection(db, 'gallery'), {
        title: item.title || '',
        caption: item.caption || '',
        category: item.category || 'Campus',
        type: ['video', 'link'].includes(item.type) ? item.type : 'image',
        url: item.url,
        createdAt: serverTimestamp()
      });
      return created.id;
    },

    async deleteGalleryItem(itemId) {
      await deleteDoc(doc(db, 'gallery', itemId));
    },

    // ----- Knowledge base entries managed by the principal -----

    subscribeKnowledgeEntries(callback, onError) {
      return listenQuery(collection(db, 'knowledgeBase'), (entries) => {
        callback(entries.sort((a, b) => String(a.category).localeCompare(String(b.category)) || String(a.title).localeCompare(String(b.title))));
      }, onError);
    },

    async getKnowledgeEntries() {
      const snapshot = await getDocs(collection(db, 'knowledgeBase'));
      return snapshot.docs.map(docToPlain).filter((entry) => entry.published !== false);
    },

    async saveKnowledgeEntry(entry, actor) {
      const entryRef = entry.id ? doc(db, 'knowledgeBase', entry.id) : doc(collection(db, 'knowledgeBase'));
      const keywords = Array.isArray(entry.keywords)
        ? entry.keywords
        : String(entry.keywords || '')
            .split(',')
            .map((keyword) => keyword.trim().toLowerCase())
            .filter(Boolean);
      const batch = writeBatch(db);
      batch.set(entryRef, {
        category: entry.category,
        title: entry.title.trim(),
        content: entry.content.trim(),
        keywords,
        source: entry.source || 'Okatana Secondary School office',
        published: entry.published !== false,
        updatedAt: serverTimestamp(),
        updatedByName: actor.displayName || actor.email
      });
      batch.set(
        doc(collection(db, 'auditLogs')),
        auditEntry(actor, 'knowledge.saved', `Knowledge entry "${entry.title.trim()}" saved`, { entryId: entryRef.id })
      );
      await batch.commit();
      return entryRef.id;
    },

    async deleteKnowledgeEntry(entry, actor) {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'knowledgeBase', entry.id));
      batch.set(
        doc(collection(db, 'auditLogs')),
        auditEntry(actor, 'knowledge.deleted', `Knowledge entry "${entry.title}" deleted`, { entryId: entry.id })
      );
      await batch.commit();
    },

    // ----- Generic document update used by small admin forms -----

    async touch(collectionName, documentId, changes) {
      await updateDoc(doc(db, collectionName, documentId), { ...changes, updatedAt: serverTimestamp() });
    }
  };
}

export const lms = DATA_BACKEND === 'rest' ? createRestLmsRepository() : createFirebaseLmsRepository();
export default lms;
