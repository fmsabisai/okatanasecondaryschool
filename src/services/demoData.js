/**
 * The data of the demo school (public/data/demo-school.json), made ready to be written.
 * It was made on a fixed day. All dates move by whole weeks, so that the tests, the leave and the roll
 * calls of the demo are always "last week" or "next week". No Firebase here: scripts use it as well.
 */
const DAY = 864e5;
const DATE = /^\d{4}-\d\d-\d\d(?=$|_)/;
const KEEP = ['termStart', 'termEnd'];

export function prepareDemo(source, now = Date.now()) {
  const days = Math.floor((now - source.base) / DAY / 7) * 7;
  const day = (text) => text.replace(DATE, (date) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10));
  const move = (value, key) => {
    if (typeof value === 'number') return value > 1.6e12 && value < 2.4e12 ? value + days * DAY : value;
    if (typeof value === 'string') return KEEP.includes(key) ? value : day(value);
    if (Array.isArray(value)) return value.map((item) => move(item, key));
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([name, item]) => [DATE.test(name) ? day(name) : name, move(item, name)]));
    return value;
  };
  const docs = Object.fromEntries(Object.entries(source.docs).map(([path, data]) => [path.split('/').map((part) => (DATE.test(part) ? day(part) : part)).join('/'), move(data)]));
  return { docs, rtdb: move(source.rtdb), accounts: source.accounts, code: source.code };
}

/** Everything testers can leave behind: collections at the top, and below another document. */
export const TOP = ['activities', 'auditLogs', 'calculations', 'chatCards', 'chatRooms', 'classes', 'gallery', 'heroSlides', 'hostelBeds', 'hostelDuty', 'hostelIncidents', 'hostelLeave', 'hostelRollCalls', 'hostelRooms', 'hubActivities', 'hubAssess', 'hubClasses', 'hubMarks', 'hubProfiles', 'hubSchemes', 'hubSyllabi', 'knowledgeBase', 'learners', 'liveUpdates', 'lrc', 'lrcPortfolios', 'notices', 'recordSheets', 'schoolBoard', 'staffChanges', 'staffClaims', 'staffCodes', 'staffPhotos', 'staffPosts', 'staffProfiles', 'staffRoster', 'teacherTimetables', 'testDates', 'timetables', 'usernames', 'users'];
export const BELOW = ['grades', 'submissions', 'testSeriesLog', 'classMarks', 'attendance', 'reports', 'files'];
