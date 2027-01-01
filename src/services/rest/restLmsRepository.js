/**
 * REST implementation of the LMS repository for the Hostinger Node.js stack.
 *
 * Method names, arguments and return shapes match createFirebaseLmsRepository()
 * in ../lmsService.js exactly. The server is responsible for the same rules the
 * Firestore security rules enforce today (role checks, guardian links, append-only
 * audit log) and for writing the grade, test series log entry, submission status
 * and audit entry in one database transaction when POST /activities/:id/grades is called.
 *
 * Timestamps are exchanged as epoch milliseconds.
 */

import { api, downloadBlob, liveQuery, queryString, uploadFile } from './restClient.js';
import {
  SUBJECT_GROUP_PREFIX,
  activityReachesLearner,
  isSubjectGroupClassId,
  subjectGroupId
} from '../lmsService.js';
import { compressImage } from '../../utils/media.js';

function sortByNewest(field) {
  return (items) => [...(items || [])].sort((a, b) => (b[field] || 0) - (a[field] || 0));
}

function sortByName(field) {
  return (items) => [...(items || [])].sort((a, b) => String(a[field]).localeCompare(String(b[field])));
}

function sortBySortOrder(items) {
  return [...(items || [])].sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999));
}

function actorPayload(actor) {
  return { uid: actor.uid, displayName: actor.displayName || actor.email, role: actor.role || '' };
}

function asList(payload) {
  if (Array.isArray(payload)) return payload;
  if (payload && Array.isArray(payload.items)) return payload.items;
  return [];
}

function asDocument(payload) {
  if (!payload) return null;
  if (payload.item !== undefined) return payload.item;
  return payload;
}

export function createRestLmsRepository() {
  // Same approach as the Firebase repository: photos are compressed in the browser and
  // stored with the record; videos and documents are links.
  async function preparePhoto(file, preset, onProgress) {
    const result = await compressImage(file, preset);
    if (onProgress) onProgress(100);
    return result;
  }

  return {
    backend: 'rest',

    // ----- Files -----

    preparePhoto,

    uploadStaffPhoto(staffUid, file, onProgress) {
      return preparePhoto(file, 'avatar', onProgress);
    },

    uploadPublicMedia(folder, file, onProgress) {
      const presets = { gallery: 'gallery', hostel: 'gallery', hero: 'hero', lrc: 'avatar' };
      return preparePhoto(file, presets[folder] || 'gallery', onProgress);
    },

    uploadLiveUpdateMedia(file, onProgress) {
      return preparePhoto(file, 'update', onProgress);
    },

    // ----- Audit trail -----

    async writeAudit(actor, type, summary, details) {
      await api.post('/audit-logs', { type, summary, details, actor: actorPayload(actor) });
    },

    subscribeAuditLogs(callback, onError, maxEntries = 150) {
      return liveQuery(`/audit-logs${queryString({ limit: maxEntries })}`, callback, onError, (payload) => sortByNewest('createdAt')(asList(payload)));
    },

    // ----- Classes -----

    subscribeClasses(callback, onError) {
      return liveQuery('/classes', callback, onError, (payload) =>
        asList(payload).sort((a, b) => (a.grade - b.grade) || String(a.name).localeCompare(String(b.name)))
      );
    },

    async saveClass(classRecord, actor) {
      const result = await api.put(`/classes/${encodeURIComponent(classRecord.id || '')}`, { ...classRecord, actor: actorPayload(actor) });
      return result.id;
    },

    async deleteClass(classId, actor) {
      await api.delete(`/classes/${encodeURIComponent(classId)}${queryString({ actorUid: actor.uid })}`);
    },

    // ----- Timetables -----

    subscribeTimetable(classId, callback, onError) {
      return liveQuery(`/timetables/${encodeURIComponent(classId)}`, callback, onError, asDocument);
    },

    async saveTimetable(classId, timetable, actor) {
      await api.put(`/timetables/${encodeURIComponent(classId)}`, { ...timetable, actor: actorPayload(actor) });
    },

    /**
     * Server contract: POST /timetable-imports (multipart: file + JSON fields classTimetables,
     * teacherTimetables, legend, dayOrder) stores the PDF, replaces timetables/:classId and
     * teacher-timetables/:key, saves the code legend and cycle days, writes one audit entry and
     * returns { id }. GET /timetable-imports/:id/file returns the original PDF.
     */
    async importTimetables({ file, classTimetables = [], teacherTimetables = [], legend, dayOrder, actor, onProgress }) {
      if (!file) throw new Error('Choose the timetable PDF first.');
      if (classTimetables.length === 0 && teacherTimetables.length === 0) throw new Error('Choose at least one timetable to publish.');
      const classIds = classTimetables.map((timetable) => timetable.classId);
      if (classIds.some((classId) => !classId)) throw new Error('Choose the class for every class timetable you are publishing.');
      if (new Set(classIds).size !== classIds.length) throw new Error('Two timetables are set to the same class. Each class can have one timetable.');
      const result = await uploadFile(
        '/timetable-imports',
        file,
        {
          classTimetables: JSON.stringify(classTimetables),
          teacherTimetables: JSON.stringify(teacherTimetables),
          legend: JSON.stringify(legend || {}),
          dayOrder: JSON.stringify(dayOrder || []),
          actor: JSON.stringify(actorPayload(actor))
        },
        onProgress
      );
      return result.id;
    },

    subscribeTeacherTimetable(teacherUid, callback, onError) {
      return liveQuery(`/teacher-timetables/${encodeURIComponent(teacherUid)}`, callback, onError, asDocument);
    },

    subscribeSchoolCycle(callback, onError) {
      return liveQuery('/config/school-cycle', callback, onError, asDocument);
    },

    async saveSchoolCycle({ dayOrder, anchorDate, anchorDay }, actor) {
      await api.put('/config/school-cycle', { dayOrder, anchorDate, anchorDay, actor: actorPayload(actor) });
    },

    subscribeTimetableCodes(callback, onError) {
      return liveQuery('/config/timetable-codes', callback, onError, asDocument);
    },

    async downloadTimetablePdf(importId) {
      const details = asDocument(await api.get(`/timetable-imports/${encodeURIComponent(importId)}`));
      const blob = await downloadBlob(`/timetable-imports/${encodeURIComponent(importId)}/file`);
      return { blob, fileName: (details && details.fileName) || 'timetable.pdf' };
    },

    subscribeTimetableImports(callback, onError) {
      return liveQuery('/timetable-imports?limit=20', callback, onError, (payload) => sortByNewest('createdAt')(asList(payload)));
    },

    // ----- Learners -----

    subscribeAllLearners(callback, onError) {
      return liveQuery('/learners', callback, onError, (payload) => sortByName('fullName')(asList(payload)));
    },

    subscribeLearnersByClass(classId, callback, onError) {
      if (isSubjectGroupClassId(classId)) {
        return this.subscribeLearnersBySubject(classId.slice(SUBJECT_GROUP_PREFIX.length), callback, onError);
      }
      return liveQuery(`/learners${queryString({ classId })}`, callback, onError, (payload) => sortByName('fullName')(asList(payload)));
    },

    subscribeLearnersBySubject(subjectId, callback, onError) {
      return liveQuery(`/learners${queryString({ subjectId })}`, callback, onError, (payload) => sortByName('fullName')(asList(payload)));
    },

    subscribeLearnersForActivity(activity, callback, onError) {
      if (activity.audience === 'subject') {
        return this.subscribeLearnersBySubject(activity.subjectId, callback, onError);
      }
      return this.subscribeLearnersByClass(activity.classId, callback, onError);
    },

    async saveLearnerSubjects(learner, subjects, actor) {
      await api.put(`/learners/${encodeURIComponent(learner.id)}/subjects`, { subjects, actor: actorPayload(actor) });
    },

    async setSubjectGroupMembers({ grade, subject, addLearners = [], removeLearners = [], classesOn = [], classesOff = [] }, actor) {
      await api.post(`/subject-groups/${encodeURIComponent(subjectGroupId(grade, subject))}/members`, {
        grade,
        subject,
        add: addLearners.map((learner) => learner.id),
        remove: removeLearners.map((learner) => learner.id),
        classesOn: classesOn.map((item) => item.id),
        classesOff: classesOff.map((item) => item.id),
        actor: actorPayload(actor)
      });
    },

    subscribeLearnersForGuardian(guardianUid, callback, onError) {
      return liveQuery(`/learners${queryString({ guardianUid })}`, callback, onError, asList);
    },

    subscribeLearner(learnerUid, callback, onError) {
      return liveQuery(`/learners/${encodeURIComponent(learnerUid)}`, callback, onError, asDocument);
    },

    async saveLearner(learnerUid, data, actor) {
      await api.patch(`/learners/${encodeURIComponent(learnerUid)}`, { ...data, actor: actorPayload(actor) });
    },

    // ----- Activities -----

    subscribeTeacherActivities(teacherUid, callback, onError) {
      return liveQuery(`/activities${queryString({ teacherId: teacherUid })}`, callback, onError, (payload) => sortByNewest('createdAt')(asList(payload)));
    },

    subscribeClassActivities(classId, callback, onError) {
      return liveQuery(`/activities${queryString({ classId })}`, callback, onError, (payload) => sortByNewest('createdAt')(asList(payload)));
    },

    subscribeLearnerActivities(learner, callback, onError) {
      return liveQuery(`/learners/${encodeURIComponent(learner.id)}/activities`, callback, onError, (payload) =>
        sortByNewest('createdAt')(asList(payload)).filter((activity) => activityReachesLearner(activity, learner))
      );
    },

    subscribeAllActivities(callback, onError, maxEntries = 300) {
      return liveQuery(`/activities${queryString({ limit: maxEntries })}`, callback, onError, (payload) => sortByNewest('createdAt')(asList(payload)));
    },

    subscribeActivity(activityId, callback, onError) {
      return liveQuery(`/activities/${encodeURIComponent(activityId)}`, callback, onError, asDocument);
    },

    async createActivity(activity, actor) {
      const result = await api.post('/activities', { ...activity, actor: actorPayload(actor) });
      return result.id;
    },

    async updateActivity(activityId, changes, actor) {
      await api.patch(`/activities/${encodeURIComponent(activityId)}`, { ...changes, actor: actorPayload(actor) });
    },

    async deleteActivity(activity, actor) {
      await api.delete(`/activities/${encodeURIComponent(activity.id)}${queryString({ actorUid: actor.uid })}`);
    },

    // ----- Grades -----

    subscribeActivityGrades(activityId, callback, onError) {
      return liveQuery(`/activities/${encodeURIComponent(activityId)}/grades`, callback, onError, asList);
    },

    subscribeLearnerGrade(activityId, learnerUid, callback, onError) {
      return liveQuery(
        `/activities/${encodeURIComponent(activityId)}/grades/${encodeURIComponent(learnerUid)}`,
        callback,
        onError,
        asDocument
      );
    },

    subscribeTestSeriesLog(learnerUid, callback, onError) {
      return liveQuery(`/learners/${encodeURIComponent(learnerUid)}/test-series-log`, callback, onError, (payload) =>
        asList(payload).sort((a, b) => (a.year - b.year) || (a.term - b.term) || ((a.recordedAt || 0) - (b.recordedAt || 0)))
      );
    },

    async recordGrade({ activity, learner, mark, absent = false, feedback = '', actor }) {
      await api.post(`/activities/${encodeURIComponent(activity.id)}/grades`, {
        learnerUid: learner.uid,
        learnerName: learner.fullName || learner.displayName || '',
        mark: absent ? null : Number(mark),
        absent: Boolean(absent),
        feedback,
        actor: actorPayload(actor)
      });
    },

    async recordGradesBulk({ activity, entries, actor }) {
      await api.post(`/activities/${encodeURIComponent(activity.id)}/grades/bulk`, {
        entries: entries.map((entry) => ({
          learnerUid: entry.learner.uid,
          learnerName: entry.learner.fullName || '',
          mark: entry.absent ? null : Number(entry.mark),
          absent: Boolean(entry.absent),
          feedback: entry.feedback || ''
        })),
        actor: actorPayload(actor)
      });
    },

    // ----- Submissions -----

    subscribeActivitySubmissions(activityId, callback, onError) {
      return liveQuery(`/activities/${encodeURIComponent(activityId)}/submissions`, callback, onError, asList);
    },

    subscribeMySubmission(activityId, learnerUid, callback, onError) {
      return liveQuery(
        `/activities/${encodeURIComponent(activityId)}/submissions/${encodeURIComponent(learnerUid)}`,
        callback,
        onError,
        asDocument
      );
    },

    async submitTask({ activity, learner, text, linkUrl = '', photos = [], keepPhotos = [], onProgress }) {
      const compressed = [];
      for (let index = 0; index < photos.length; index += 1) {
        compressed.push((await compressImage(photos[index], 'submission')).url);
        if (onProgress) onProgress(Math.round(((index + 1) / photos.length) * 100));
      }
      await api.put(`/activities/${encodeURIComponent(activity.id)}/submissions/${encodeURIComponent(learner.uid)}`, {
        text: text || '',
        linkUrl: linkUrl || '',
        photos: [...keepPhotos, ...compressed]
      });
    },

    subscribeTeacherPendingSubmissions(teacherUid, callback, onError) {
      return liveQuery(`/submissions${queryString({ teacherId: teacherUid, status: 'submitted' })}`, callback, onError, asList);
    },

    subscribeAllPendingSubmissions(callback, onError) {
      return liveQuery(`/submissions${queryString({ status: 'submitted' })}`, callback, onError, asList);
    },

    // ----- Attendance -----

    async saveAttendance({ classId, className, date, records, actor }) {
      await api.put(`/classes/${encodeURIComponent(classId)}/attendance/${encodeURIComponent(date)}`, {
        className,
        records,
        actor: actorPayload(actor)
      });
    },

    subscribeAttendance(learnerUid, callback, onError) {
      return liveQuery(`/learners/${encodeURIComponent(learnerUid)}/attendance`, callback, onError, (payload) =>
        asList(payload).sort((a, b) => String(b.date).localeCompare(String(a.date)))
      );
    },

    async getClassAttendance(learners, date) {
      if (learners.length === 0) return {};
      const classId = learners[0].classId;
      const payload = await api.get(`/classes/${encodeURIComponent(classId)}/attendance/${encodeURIComponent(date)}`);
      const result = {};
      asList(payload).forEach((record) => {
        result[record.learnerUid] = record.status;
      });
      return result;
    },

    // ----- Notices -----

    subscribePublicNotices(callback, onError, maxEntries = 30) {
      return liveQuery(`/notices${queryString({ audience: 'public', limit: maxEntries })}`, callback, onError, (payload) =>
        sortByNewest('createdAt')(asList(payload))
      );
    },

    subscribeClassNotices(classId, callback, onError, maxEntries = 50) {
      return liveQuery(`/notices${queryString({ classId, limit: maxEntries })}`, callback, onError, (payload) =>
        sortByNewest('createdAt')(asList(payload))
      );
    },

    subscribeAllNotices(callback, onError, maxEntries = 100) {
      return liveQuery(`/notices${queryString({ limit: maxEntries })}`, callback, onError, (payload) => sortByNewest('createdAt')(asList(payload)));
    },

    async createNotice(notice, actor) {
      const result = await api.post('/notices', { ...notice, actor: actorPayload(actor) });
      return result.id;
    },

    async deleteNotice(notice, actor) {
      await api.delete(`/notices/${encodeURIComponent(notice.id)}${queryString({ actorUid: actor.uid })}`);
    },

    // ----- Live updates -----

    subscribeLiveUpdates(callback, onError, maxEntries = 25) {
      return liveQuery(`/live-updates${queryString({ limit: maxEntries })}`, callback, onError, (payload) => sortByNewest('createdAt')(asList(payload)));
    },

    async postLiveUpdate(update, actor) {
      await api.post('/live-updates', { ...update, actor: actorPayload(actor) });
    },

    async deleteLiveUpdate(updateId) {
      await api.delete(`/live-updates/${encodeURIComponent(updateId)}`);
    },

    // ----- Staff directory -----

    subscribeStaffProfiles(callback, onError) {
      return liveQuery('/staff-profiles', callback, onError, (payload) =>
        sortBySortOrder(asList(payload).filter((profile) => profile.visible !== false))
      );
    },

    subscribeStaffProfile(staffUid, callback, onError) {
      return liveQuery(`/staff-profiles/${encodeURIComponent(staffUid)}`, callback, onError, asDocument);
    },

    async saveStaffProfile(staffUid, profile, actor) {
      await api.put(`/staff-profiles/${encodeURIComponent(staffUid)}`, { ...profile, actor: actorPayload(actor) });
    },

    // ----- LRC -----

    subscribeLrc(callback, onError) {
      return liveQuery('/lrc', callback, onError, (payload) => sortBySortOrder(asList(payload)));
    },

    async saveLrcMember(member) {
      const result = member.id ? await api.put(`/lrc/${encodeURIComponent(member.id)}`, member) : await api.post('/lrc', member);
      return result.id;
    },

    async deleteLrcMember(memberId) {
      await api.delete(`/lrc/${encodeURIComponent(memberId)}`);
    },

    // ----- LRC portfolios -----

    subscribeLrcPortfolios(callback, onError) {
      return liveQuery('/lrc-portfolios', callback, onError, (payload) => sortBySortOrder(asList(payload)));
    },

    async saveLrcPortfolio(portfolio, actor) {
      const body = { ...portfolio, actor: actorPayload(actor) };
      if (portfolio.id) {
        await api.put(`/lrc-portfolios/${encodeURIComponent(portfolio.id)}`, body);
      } else {
        await api.post('/lrc-portfolios', body);
      }
    },

    async deleteLrcPortfolio(portfolio, allPortfolios, actor) {
      await api.delete(`/lrc-portfolios/${encodeURIComponent(portfolio.id)}${queryString({ actorUid: actor.uid })}`);
    },

    async setLrcMembership(learner, isMember, allPortfolios, actor) {
      await api.put(`/learners/${encodeURIComponent(learner.id)}/lrc`, { member: Boolean(isMember), actor: actorPayload(actor) });
    },

    async assignLrcPortfolio(learner, portfolioId, allPortfolios, actor, { transfer = false } = {}) {
      await api.post(`/learners/${encodeURIComponent(learner.id)}/lrc/portfolios`, { portfolioId, transfer, actor: actorPayload(actor) });
    },

    async removeLrcPortfolio(learnerId, portfolioId, allPortfolios, actor) {
      await api.delete(`/learners/${encodeURIComponent(learnerId)}/lrc/portfolios/${encodeURIComponent(portfolioId)}${queryString({ actorUid: actor.uid })}`);
    },

    async saveLrcCard(learnerId, card) {
      await api.patch(`/lrc/${encodeURIComponent(learnerId)}`, card);
    },

    // ----- School board -----

    subscribeSchoolBoard(callback, onError) {
      return liveQuery('/school-board', callback, onError, (payload) => sortBySortOrder(asList(payload)));
    },

    async saveBoardMember(member, actor) {
      const body = { ...member, actor: actorPayload(actor) };
      const result = member.id ? await api.put(`/school-board/${encodeURIComponent(member.id)}`, body) : await api.post('/school-board', body);
      return result.id;
    },

    async deleteBoardMember(member, actor) {
      await api.delete(`/school-board/${encodeURIComponent(member.id)}${queryString({ actorUid: actor.uid })}`);
    },

    // ----- Hero slides -----

    subscribeHeroSlides(callback, onError) {
      return liveQuery('/hero-slides', callback, onError, (payload) =>
        sortBySortOrder(asList(payload).filter((slide) => slide.active !== false))
      );
    },

    async saveHeroSlide(slide) {
      const result = slide.id ? await api.put(`/hero-slides/${encodeURIComponent(slide.id)}`, slide) : await api.post('/hero-slides', slide);
      return result.id;
    },

    async deleteHeroSlide(slideId) {
      await api.delete(`/hero-slides/${encodeURIComponent(slideId)}`);
    },

    // ----- Gallery -----

    subscribeGallery(callback, onError) {
      return liveQuery('/gallery', callback, onError, (payload) => sortByNewest('createdAt')(asList(payload)));
    },

    async addGalleryItem(item) {
      const result = await api.post('/gallery', item);
      return result.id;
    },

    async deleteGalleryItem(itemId) {
      await api.delete(`/gallery/${encodeURIComponent(itemId)}`);
    },

    // ----- Knowledge base -----

    subscribeKnowledgeEntries(callback, onError) {
      return liveQuery('/knowledge-base', callback, onError, asList);
    },

    async getKnowledgeEntries() {
      const payload = await api.get(`/knowledge-base${queryString({ published: true })}`);
      return asList(payload).filter((entry) => entry.published !== false);
    },

    async saveKnowledgeEntry(entry, actor) {
      const body = { ...entry, actor: actorPayload(actor) };
      const result = entry.id
        ? await api.put(`/knowledge-base/${encodeURIComponent(entry.id)}`, body)
        : await api.post('/knowledge-base', body);
      return result.id;
    },

    async deleteKnowledgeEntry(entry, actor) {
      await api.delete(`/knowledge-base/${encodeURIComponent(entry.id)}${queryString({ actorUid: actor.uid })}`);
    },

    async touch(collectionName, documentId, changes) {
      await api.patch(`/${collectionName}/${encodeURIComponent(documentId)}`, changes);
    }
  };
}
