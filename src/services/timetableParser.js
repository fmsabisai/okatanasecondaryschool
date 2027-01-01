/**
 * Timetable PDF parser.
 *
 * Okatana builds its timetables in aSc Timetables and exports them as PDF. The school
 * runs a seven-day cycle (Day 1 to Day 7) rather than Monday to Friday. Two kinds of
 * page are understood:
 *
 *   Teacher timetables  title "Teacher ABISAI NDAPUNIKWA"; each cell shows the subject
 *                       code top-left (COMP.SC/AGR), the room top-right (COMP LAB) and the
 *                       class or classes in large type (8A, 10A/10C/10E/10B).
 *   Class timetables    title naming a class (8A, Grade 10 C); each cell shows the subject
 *                       with the teacher and room.
 *
 * How it works
 *   1. extractPdfPages() returns every text fragment with its position, and every line
 *      the PDF draws (the borders of the timetable grid).
 *   2. The day labels (Day 1 ... Day 7, or Monday ... Friday) give the rows (or columns),
 *      and the period headers (1 ... 8, BREAK, with times such as 8:00 - 8:40) the periods.
 *   3. The drawn borders split each day into cells, so a double lesson in a merged cell is
 *      recognised as covering both periods. Without borders, fragments are placed by position.
 *   4. Teacher timetables are turned into class timetables by buildClassTimetables():
 *      every lesson is copied to each class it names, and lessons several teachers teach to
 *      the same classes at the same time (elective blocks) are shown together.
 *
 * Nothing is invented: codes are expanded only through the code legend (which the
 * administrator can edit), unknown codes stay exactly as printed, and every timetable is
 * reviewed before it is published.
 */

import { SUBJECTS, WEEK_DAYS } from './lmsService.js';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

export const MAX_TIMETABLE_PDF_BYTES = 4 * 1024 * 1024;

/**
 * Subject codes used on the school's aSc timetables, mapped to subject names. The
 * administrator can change or add codes on the import screen; those changes are saved in
 * config/timetableCodes and passed to the parser as `legend`.
 */
export const DEFAULT_CODE_LEGEND = {
  ACC: 'Accounting',
  AGR: 'Agriculture',
  AGRIC: 'Agriculture',
  ARTS: 'Arts',
  BIO: 'Biology',
  CHEM: 'Chemistry',
  COMP: 'Computer Science',
  'COMP.SC': 'Computer Science',
  'COMP.SCI': 'Computer Science',
  DEV: 'Development Studies',
  'DEV.STD': 'Development Studies',
  'DEV.STUD': 'Development Studies',
  ENG: 'English',
  ENT: 'Entrepreneurship',
  ENTREP: 'Entrepreneurship',
  FF: 'Fashion and Fabrics',
  GEO: 'Geography',
  HE: 'Home Economics',
  HIS: 'History',
  LS: 'Life Skills',
  LSC: 'Life Science',
  MATH: 'Mathematics',
  MW: 'Metalwork',
  OSH: 'Oshindonga',
  PE: 'Physical Education',
  PHSC: 'Physical Science',
  PHY: 'Physics',
  PHYSICS: 'Physics',
  READING: 'Reading',
  RME: 'Religious and Moral Education',
  TD: 'Technical Drawing',
  TS: 'Technical Studies',
  WW: 'Woodwork'
};

const EXTRA_SUBJECTS = ['Physical Education', 'Arts', 'Religious and Moral Education', 'Study period', 'Physical Science', 'Life Skills', 'Development Studies', 'Reading'];

/** Alternative spellings used on class timetables, mapped to the portal's subject names. */
const SUBJECT_ALIASES = {
  Mathematics: ['mathematics', 'maths', 'math', 'mat', 'mth', 'ma'],
  English: ['english', 'eng', 'esl', 'efl', 'english second language', 'english first language', 'en'],
  Oshindonga: ['oshindonga', 'osh', 'oshi', 'oshin', 'ndonga', 'os'],
  Physics: ['physics', 'phy', 'phys', 'ph'],
  Chemistry: ['chemistry', 'chem', 'che', 'ch'],
  Biology: ['biology', 'bio', 'bi'],
  'Life Science': ['life science', 'life sciences', 'lsc', 'l sci'],
  Geography: ['geography', 'geo', 'geog', 'ge'],
  History: ['history', 'hist', 'his', 'hi'],
  Agriculture: ['agriculture', 'agric', 'agri', 'agr', 'ag'],
  Accounting: ['accounting', 'acc', 'acct', 'accn'],
  Entrepreneurship: ['entrepreneurship', 'entrep', 'entre', 'entr', 'ent'],
  'Computer Science': ['computer science', 'comp sci', 'comp.sci', 'comp.sc', 'computer studies', 'ict', 'cs', 'comp', 'cst'],
  'Fashion and Fabrics': ['fashion and fabrics', 'fashion & fabrics', 'fashion', 'f&f', 'ff', 'fab'],
  'Home Economics': ['home economics', 'home ec', 'home econ', 'he', 'hec'],
  'Technical Studies': ['technical studies', 'tech studies', 'ts', 'tst'],
  'Technical Drawing': ['technical drawing', 'tech drawing', 'td', 'tdr'],
  Woodwork: ['woodwork', 'wood work', 'ww', 'wwk'],
  Metalwork: ['metalwork', 'metal work', 'mw', 'mwk'],
  'Physical Education': ['physical education', 'pe', 'p.e', 'phys ed', 'sport', 'sports'],
  Arts: ['arts', 'art', 'arts and culture', 'visual arts'],
  'Religious and Moral Education': ['religious and moral education', 'rme', 'religious education', 're', 'bible'],
  'Study period': ['study period', 'study', 'stu'],
  'Physical Science': ['physical science', 'phys sci', 'phsc', 'psc', 'ps'],
  'Life Skills': ['life skills', 'lifeskills', 'lsk', 'ls'],
  'Development Studies': ['development studies', 'dev.stud', 'dev.std', 'dev studies', 'dev'],
  Reading: ['reading']
};

const WEEKDAY_PATTERNS = [
  { day: 'Monday', pattern: /^(monday|mon|mo|maandag|ma)\.?$/i },
  { day: 'Tuesday', pattern: /^(tuesday|tues|tue|tu|dinsdag|di)\.?$/i },
  { day: 'Wednesday', pattern: /^(wednesday|wed|we|woensdag|wo)\.?$/i },
  { day: 'Thursday', pattern: /^(thursday|thurs|thur|thu|th|donderdag|do)\.?$/i },
  { day: 'Friday', pattern: /^(friday|fri|fr|vrydag|vrijdag|vr)\.?$/i }
];
const CYCLE_DAY_PATTERN = /^(?:day|dag|d)\s*\.?\s*(\d{1,2})$/i;

const TIME_RANGE = /(\d{1,2})\s*[:.hH]\s*(\d{2})\s*(?:-|–|—|to)\s*(\d{1,2})\s*[:.hH]\s*(\d{2})/;
const PERIOD_NUMBER = /^(?:(?:period|per|p|les|lesson)\.?\s*)?(\d{1,2})\.?$/i;
const BREAK_WORDS = /\b(break|lunch|interval|recess|tea|assembly)\b/i;
const TEACHER_PATTERN = /^(mr|mrs|ms|miss|mx|dr|me|mev|mnr)\.?\s+\S+/i;
const ROOM_PATTERN = /^(room|rm|r|lab|laboratory|class|classroom|hall|block|venue|library|libr|workshop|ws|comp lab)\s*\.?\s*[\w-]*$|^[A-Z]{1,3}-\d{1,3}$/i;
const CLASS_TOKEN = /^(8|9|10|11|12)\s*[A-H]?$/i;

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function normalizeText(text) {
  return String(text || '')
    .replace(/ /g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeKey(text) {
  return normalizeText(text)
    .toLowerCase()
    .replace(/[^a-z0-9&\s.]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function pad(number) {
  return String(number).padStart(2, '0');
}

function toClock(hours, minutes) {
  const hourNumber = Number(hours);
  const minuteNumber = Number(minutes);
  if (!Number.isFinite(hourNumber) || !Number.isFinite(minuteNumber) || hourNumber > 23 || minuteNumber > 59) return '';
  return `${pad(hourNumber)}:${pad(minuteNumber)}`;
}

function titleCase(text) {
  return normalizeText(text)
    .toLowerCase()
    .replace(/(^|[\s'-])([a-z])/g, (match, separator, letter) => `${separator}${letter.toUpperCase()}`);
}

/** Reads "07:30-08:10", "8:00 - 8:40" or "07h30 to 08h10" into { start, end }. */
export function parseTimeRange(text) {
  const match = normalizeText(text).match(TIME_RANGE);
  if (!match) return null;
  const start = toClock(match[1], match[2]);
  const end = toClock(match[3], match[4]);
  if (!start || !end) return null;
  return { start, end };
}

/** "Day 3" for "Day 3", "DAY3" or "D3"; "Monday" for "Mon"; otherwise null. */
function dayOf(text) {
  const clean = normalizeText(text).replace(/[,:;]$/, '');
  const cycle = clean.match(CYCLE_DAY_PATTERN);
  if (cycle && Number(cycle[1]) >= 1 && Number(cycle[1]) <= 14) return `Day ${Number(cycle[1])}`;
  for (const { day, pattern } of WEEKDAY_PATTERNS) {
    if (pattern.test(clean)) return day;
  }
  return null;
}

/** Sort position of a day label: Day N by N, weekdays in week order. */
function daySortKey(day) {
  const cycle = String(day).match(/^Day (\d+)$/);
  if (cycle) return Number(cycle[1]);
  return WEEK_DAYS.indexOf(day) + 1;
}

/** Builds the alias table once: [{ alias, subject }] sorted longest alias first. */
const ALIAS_TABLE = (() => {
  const table = [];
  const allSubjects = [...new Set([...SUBJECTS, ...EXTRA_SUBJECTS])];
  allSubjects.forEach((subject) => {
    const aliases = new Set([normalizeKey(subject), ...(SUBJECT_ALIASES[subject] || []).map(normalizeKey)]);
    aliases.forEach((alias) => {
      if (alias) table.push({ alias, subject });
    });
  });
  return table.sort((a, b) => b.alias.length - a.alias.length);
})();

/**
 * Matches the text of a class timetable cell line to a subject.
 * Full names may appear anywhere in the line; short abbreviations must be the whole
 * line or its first word, so that "MA" in a teacher's initials is not read as Mathematics.
 */
export function matchSubject(text) {
  const key = normalizeKey(text);
  if (!key) return null;
  const firstWord = key.split(' ')[0].replace(/\.$/, '');
  for (const { alias, subject } of ALIAS_TABLE) {
    if (key === alias || key === alias.replace(/\.$/, '')) return subject;
    if (alias.length >= 5 && (key.startsWith(`${alias} `) || key.includes(` ${alias} `) || key.endsWith(` ${alias}`))) return subject;
  }
  for (const { alias, subject } of ALIAS_TABLE) {
    if (alias.length < 5 && firstWord === alias.replace(/\.$/, '')) return subject;
  }
  return null;
}

/**
 * Expands a timetable code such as "COMP.SC/AGR" or "ENG(B)/PHY(A)" through the legend.
 * Returns { parts: [{ code, base, set, subject }], subjects: [...], unknown: [...] }.
 * A code missing from the legend is reported in `unknown` and shown exactly as printed.
 */
export function expandCode(code, legend = DEFAULT_CODE_LEGEND) {
  const parts = normalizeText(code)
    .split('/')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const setMatch = part.match(/^(.*?)\s*\(([A-Z0-9]{1,3})\)$/i);
      const base = (setMatch ? setMatch[1] : part).toUpperCase();
      const set = setMatch ? setMatch[2].toUpperCase() : '';
      const subject = legend[base] || '';
      return { code: part, base, set, subject };
    });
  const subjects = [];
  const unknown = [];
  parts.forEach((part) => {
    if (part.subject) {
      if (!subjects.includes(part.subject)) subjects.push(part.subject);
    } else if (!unknown.includes(part.base)) {
      unknown.push(part.base);
    }
  });
  return { parts, subjects, unknown };
}

/** Short label for a cell: the subject names, or "Elective block" when there are many. */
export function codeLabel(code, legend = DEFAULT_CODE_LEGEND) {
  const { parts } = expandCode(code, legend);
  const names = [];
  parts.forEach((part) => {
    const name = part.subject ? (part.set ? `${part.subject} (${part.set})` : part.subject) : part.code;
    if (!names.includes(name)) names.push(name);
  });
  if (names.length > 3) return 'Elective block';
  return names.join(' / ') || normalizeText(code);
}

/** Splits the lines of one class timetable cell into subject, teacher and venue. */
export function interpretCell(lines) {
  const cleanLines = lines.map(normalizeText).filter(Boolean);
  const raw = cleanLines.join(' / ');
  if (!cleanLines.length) return null;
  if (cleanLines.every((line) => BREAK_WORDS.test(line))) {
    return { isBreak: true, raw };
  }

  let subject = '';
  let matched = false;
  let subjectLineIndex = -1;
  cleanLines.some((line, index) => {
    const found = matchSubject(line);
    if (found) {
      subject = found;
      matched = true;
      subjectLineIndex = index;
      return true;
    }
    return false;
  });

  let teacherName = '';
  let room = '';
  const leftovers = [];
  cleanLines.forEach((line, index) => {
    if (index === subjectLineIndex) return;
    if (!teacherName && TEACHER_PATTERN.test(line)) {
      teacherName = line;
      return;
    }
    if (!room && ROOM_PATTERN.test(line)) {
      room = line;
      return;
    }
    leftovers.push(line);
  });

  if (!matched) {
    // Keep the PDF's own wording rather than guessing a subject.
    subject = leftovers.shift() || cleanLines[0];
  }
  // A short all-capital token left over is usually the teacher's initials (for example "NA" or "MKH").
  if (!teacherName) {
    const initialsIndex = leftovers.findIndex((line) => /^[A-Z][A-Za-z.]{1,4}$/.test(line) && (matched || !matchSubject(line)));
    if (initialsIndex >= 0) teacherName = leftovers.splice(initialsIndex, 1)[0];
  }
  if (!room) {
    const roomIndex = leftovers.findIndex((line) => /^[A-Z]?\d{1,3}[A-Z]?$/.test(line));
    if (roomIndex >= 0) room = leftovers.splice(roomIndex, 1)[0];
  }

  return {
    subject,
    teacherName,
    room,
    raw,
    matched,
    note: leftovers.join(' / ')
  };
}

// ---------------------------------------------------------------------------
// pdf.js extraction (browser)
// ---------------------------------------------------------------------------

let pdfjsPromise = null;

async function loadPdfJs() {
  if (!pdfjsPromise) {
    pdfjsPromise = Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]).then(([pdfjs, worker]) => {
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
      return pdfjs;
    });
  }
  return pdfjsPromise;
}

/**
 * Reads every page of a PDF file and returns its text fragments and drawn lines with
 * positions measured from the top-left corner of the page, in PDF points.
 *   [{ pageNumber, width, height, items: [{ text, x, y, width, height, rotated }], lines: [{ x1, y1, x2, y2 }] }]
 */
export async function extractPdfPages(file, onProgress) {
  if (!file) throw new Error('Choose a PDF file.');
  if (file.type && file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name || '')) {
    throw new Error('The timetable must be a PDF file.');
  }
  if (file.size > MAX_TIMETABLE_PDF_BYTES) {
    throw new Error(`The PDF is ${(file.size / 1024 / 1024).toFixed(1)} MB. The largest file the portal accepts is 4 MB.`);
  }
  const pdfjs = await loadPdfJs();
  const data = new Uint8Array(await file.arrayBuffer());
  const documentProxy = await pdfjs.getDocument({ data, isEvalSupported: false }).promise;
  const pages = [];
  for (let pageNumber = 1; pageNumber <= documentProxy.numPages; pageNumber += 1) {
    const page = await documentProxy.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const pageData = textContentToPage(content, viewport, pageNumber);
    try {
      pageData.lines = operatorListToLines(await page.getOperatorList(), viewport, pdfjs.OPS);
    } catch (error) {
      pageData.lines = [];
    }
    pages.push(pageData);
    if (onProgress) onProgress(Math.round((pageNumber / documentProxy.numPages) * 100));
  }
  await documentProxy.destroy();
  return pages;
}

/** Converts pdf.js getTextContent() output into positioned fragments (also used by the tests). */
export function textContentToPage(content, viewport, pageNumber) {
  const items = [];
  content.items.forEach((item) => {
    const text = normalizeText(item.str);
    if (!text) return;
    const [scaleX, skewY, , , translateX, translateY] = item.transform;
    const rotated = Math.abs(skewY) > Math.abs(scaleX);
    const fontHeight = Math.abs(item.height || item.transform[3] || 10);
    const [x, baselineY] = viewport.convertToViewportPoint(translateX, translateY);
    items.push({
      text,
      x,
      y: baselineY - fontHeight,
      width: item.width || fontHeight * 0.5 * text.length,
      height: fontHeight,
      rotated
    });
  });
  return { pageNumber, width: viewport.width, height: viewport.height, items, lines: [] };
}

function multiply(outer, inner) {
  const [a1, b1, c1, d1, e1, f1] = outer;
  const [a2, b2, c2, d2, e2, f2] = inner;
  return [a1 * a2 + c1 * b2, b1 * a2 + d1 * b2, a1 * c2 + c1 * d2, b1 * c2 + d1 * d2, a1 * e2 + c1 * f2 + e1, b1 * e2 + d1 * f2 + f1];
}

function applyMatrix(matrix, x, y) {
  const [a, b, c, d, e, f] = matrix;
  return [a * x + c * y + e, b * x + d * y + f];
}

/**
 * Collects the straight lines drawn on a page (the borders of the timetable grid) from
 * pdf.js getOperatorList() output, in the same top-left coordinates as the text.
 */
export function operatorListToLines(operatorList, viewport, OPS) {
  const lines = [];
  let matrix = [1, 0, 0, 1, 0, 0];
  const stack = [];
  const toPage = (x, y) => {
    const [pdfX, pdfY] = applyMatrix(matrix, x, y);
    return viewport.convertToViewportPoint(pdfX, pdfY);
  };
  const pushLine = (from, to) => {
    lines.push({ x1: from[0], y1: from[1], x2: to[0], y2: to[1] });
  };
  operatorList.fnArray.forEach((fn, index) => {
    const args = operatorList.argsArray[index];
    if (fn === OPS.save) {
      stack.push(matrix);
    } else if (fn === OPS.restore) {
      matrix = stack.pop() || [1, 0, 0, 1, 0, 0];
    } else if (fn === OPS.transform) {
      matrix = multiply(matrix, args);
    } else if (fn === OPS.constructPath && Array.isArray(args) && Array.isArray(args[0])) {
      const [pathOps, coords] = args;
      let cursor = 0;
      let current = null;
      let start = null;
      pathOps.forEach((pathOp) => {
        if (pathOp === OPS.moveTo) {
          current = toPage(coords[cursor], coords[cursor + 1]);
          start = current;
          cursor += 2;
        } else if (pathOp === OPS.lineTo) {
          const next = toPage(coords[cursor], coords[cursor + 1]);
          if (current) pushLine(current, next);
          current = next;
          cursor += 2;
        } else if (pathOp === OPS.rectangle) {
          const [x, y, width, height] = coords.slice(cursor, cursor + 4);
          const corners = [toPage(x, y), toPage(x + width, y), toPage(x + width, y + height), toPage(x, y + height)];
          corners.forEach((corner, cornerIndex) => pushLine(corner, corners[(cornerIndex + 1) % 4]));
          cursor += 4;
        } else if (pathOp === OPS.curveTo) {
          current = toPage(coords[cursor + 4], coords[cursor + 5]);
          cursor += 6;
        } else if (pathOp === OPS.curveTo2 || pathOp === OPS.curveTo3) {
          current = toPage(coords[cursor + 2], coords[cursor + 3]);
          cursor += 4;
        } else if (pathOp === OPS.closePath) {
          if (current && start) pushLine(current, start);
          current = start;
        }
      });
    }
  });
  return lines;
}

// ---------------------------------------------------------------------------
// Layout analysis
// ---------------------------------------------------------------------------

function centreX(item) {
  return item.x + item.width / 2;
}

function centreY(item) {
  return item.y + item.height / 2;
}

/** Groups numbers into clusters whose members are within `tolerance` of the previous one. */
function cluster(values, tolerance) {
  const sorted = [...values].sort((a, b) => a.value - b.value);
  const groups = [];
  sorted.forEach((entry) => {
    const last = groups[groups.length - 1];
    if (last && entry.value - last.max <= tolerance) {
      last.members.push(entry);
      last.max = entry.value;
    } else {
      groups.push({ min: entry.value, max: entry.value, members: [entry] });
    }
  });
  return groups.map((group) => ({
    ...group,
    centre: group.members.reduce((total, member) => total + member.value, 0) / group.members.length
  }));
}

/** Band edges halfway between neighbouring centres; the outer bands extend half a step. */
function bandsFor(centres) {
  const sorted = [...centres].sort((a, b) => a - b);
  const steps = sorted.slice(1).map((value, index) => value - sorted[index]);
  const typical = steps.length ? median(steps) : 60;
  return sorted.map((centre, index) => {
    const before = index === 0 ? centre - typical / 2 : (sorted[index - 1] + centre) / 2;
    const after = index === sorted.length - 1 ? centre + typical / 2 : (centre + sorted[index + 1]) / 2;
    return { centre, start: before, end: after };
  });
}

/** Joins fragments into lines, top to bottom; a wide gap on one line starts a new entry. */
function linesOf(items) {
  const sorted = [...items].sort((a, b) => a.y - b.y || a.x - b.x);
  const lines = [];
  sorted.forEach((item) => {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.y - item.y) <= Math.max(2, item.height * 0.45)) {
      last.items.push(item);
    } else {
      lines.push({ y: item.y, items: [item] });
    }
  });
  const result = [];
  lines.forEach((line) => {
    const ordered = line.items.sort((a, b) => a.x - b.x);
    let current = [];
    ordered.forEach((item) => {
      const previous = current[current.length - 1];
      if (previous && item.x - (previous.x + previous.width) > Math.max(6, item.height * 1.2)) {
        result.push(current.map((part) => part.text).join(' '));
        current = [];
      }
      current.push(item);
    });
    if (current.length) result.push(current.map((part) => part.text).join(' '));
  });
  return result.map((text) => text.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

/** Joins wrapped lines of a code or class list: "10A/10C/" + "10E/10B", "10A/10E" + "10D". */
function joinWrapped(lines) {
  return lines.reduce((joined, line) => {
    if (!joined) return line;
    if (joined.endsWith('/') || line.startsWith('/')) return `${joined}${line}`;
    return `${joined}/${line}`;
  }, '');
}

/**
 * Period headers often print the number and the time on separate lines. Clusters that
 * only hold a time are joined to the nearest cluster holding a period number or a break.
 */
function mergeHeaderClusters(groups) {
  const isPrimary = (group) => group.members.some((member) => PERIOD_NUMBER.test(member.item.text) || BREAK_WORDS.test(member.item.text));
  const primaries = groups.filter(isPrimary);
  if (primaries.length < 2) return groups;
  const spacing = median(primaries.slice(1).map((group, index) => group.centre - primaries[index].centre));
  const merged = primaries.map((group) => ({ ...group, members: [...group.members] }));
  groups
    .filter((group) => !isPrimary(group))
    .forEach((group) => {
      const nearest = merged.reduce((best, candidate) => (Math.abs(candidate.centre - group.centre) < Math.abs(best.centre - group.centre) ? candidate : best), merged[0]);
      if (Math.abs(nearest.centre - group.centre) <= spacing * 0.6) {
        nearest.members.push(...group.members);
      } else {
        merged.push({ ...group, members: [...group.members] });
      }
    });
  return merged.sort((a, b) => a.centre - b.centre);
}

/** Finds the day labels and returns one group of days per timetable on the page. */
function findDayGroups(items) {
  const anchors = items
    .filter((item) => !item.rotated)
    .map((item) => ({ item, day: dayOf(item.text) }))
    .filter((entry) => entry.day);
  if (anchors.length < 3) return [];

  // Days in one vertical column (days are rows) share an x position.
  const byColumn = cluster(anchors.map((entry) => ({ value: entry.item.x, entry })), 12).filter((group) => new Set(group.members.map((member) => member.entry.day)).size >= 3);
  // Days in one horizontal line (days are columns) share a y position.
  const byRow = cluster(anchors.map((entry) => ({ value: entry.item.y, entry })), 4).filter((group) => new Set(group.members.map((member) => member.entry.day)).size >= 3);

  const groups = [];
  if (byColumn.length && (!byRow.length || byColumn[0].members.length >= byRow[0].members.length)) {
    // Days are rows. Several timetables stacked on one page repeat the column of days.
    byColumn.forEach((column) => {
      const ordered = column.members.map((member) => member.entry).sort((a, b) => a.item.y - b.item.y);
      let current = [];
      ordered.forEach((entry) => {
        if (current.length && daySortKey(entry.day) <= daySortKey(current[current.length - 1].day)) {
          groups.push({ orientation: 'rows', anchors: current });
          current = [];
        }
        current.push(entry);
      });
      if (current.length) groups.push({ orientation: 'rows', anchors: current });
    });
  } else if (byRow.length) {
    byRow.forEach((row) => {
      const ordered = row.members.map((member) => member.entry).sort((a, b) => a.item.x - b.item.x);
      groups.push({ orientation: 'columns', anchors: ordered });
    });
  }
  return groups.filter((group) => new Set(group.anchors.map((anchor) => anchor.day)).size >= 3);
}

/** Recognises a class such as "8A", "Grade 10 B" or "Gr. 12C" in the title text. */
function guessClassName(titleText) {
  const match = normalizeText(titleText).match(/\b(?:grade|gr\.?|class|klas)?\s*(8|9|10|11|12)\s*[-–]?\s*([A-H])\b/i);
  if (!match) return '';
  return `${match[1]}${match[2].toUpperCase()}`;
}

function compactClassKey(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/grade|gr\.?|class/g, '')
    .replace(/[^a-z0-9]/g, '');
}

/** Picks the portal class whose name appears in the timetable title. */
export function matchClass(titleText, classes) {
  const titleKey = compactClassKey(titleText);
  const guess = guessClassName(titleText);
  const guessKey = compactClassKey(guess);
  const byGuess = classes.find((item) => guessKey && compactClassKey(item.name) === guessKey);
  if (byGuess) return byGuess;
  const contained = classes
    .filter((item) => {
      const key = compactClassKey(item.name);
      return key.length >= 2 && titleKey.includes(key);
    })
    .sort((a, b) => compactClassKey(b.name).length - compactClassKey(a.name).length);
  return contained[0] || null;
}

/**
 * Matches a class label printed on a teacher timetable ("8A", "12") to a portal class.
 * "12" (the whole AS level group) matches a class named 12 or AS, or the only grade 12 class.
 */
export function matchClassToken(token, classes) {
  const key = compactClassKey(token);
  const exact = classes.find((item) => compactClassKey(item.name) === key);
  if (exact) return exact;
  if (/^\d+$/.test(key)) {
    const grade = Number(key);
    const named = classes.find((item) => Number(item.grade) === grade && ['as', 'aslevel', `${grade}`].includes(compactClassKey(item.name)));
    if (named) return named;
    const ofGrade = classes.filter((item) => Number(item.grade) === grade);
    if (ofGrade.length === 1) return ofGrade[0];
  }
  return null;
}

function nameTokens(name) {
  return normalizeText(name)
    .toLowerCase()
    .replace(/^(teacher|mr|mrs|ms|miss|dr)\.?\s+/, '')
    .replace(/[^a-z\s'-]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 1 && !['mr', 'mrs', 'ms', 'miss', 'dr'].includes(token));
}

/** Finds the staff account for "ABISAI NDAPUNIKWA": every printed name must appear in the account name. */
export function matchStaff(printedName, staff) {
  const wanted = nameTokens(printedName);
  if (!wanted.length) return null;
  const candidates = staff.filter((person) => {
    const have = new Set(nameTokens(person.displayName || person.name || ''));
    return wanted.every((token) => have.has(token));
  });
  return candidates.length === 1 ? candidates[0] : null;
}

/** Vertical (rows layout) or horizontal (columns layout) borders crossing one day. */
function cellEdgesForDay(page, rowsLayout, dayCentre, gridStart, gridEnd) {
  const edges = page.lines
    .filter((line) => {
      if (rowsLayout) {
        const vertical = Math.abs(line.x1 - line.x2) < 0.8;
        const low = Math.min(line.y1, line.y2);
        const high = Math.max(line.y1, line.y2);
        return vertical && low <= dayCentre && high >= dayCentre && line.x1 >= gridStart - 2 && line.x1 <= gridEnd + 2;
      }
      const horizontal = Math.abs(line.y1 - line.y2) < 0.8;
      const low = Math.min(line.x1, line.x2);
      const high = Math.max(line.x1, line.x2);
      return horizontal && low <= dayCentre && high >= dayCentre && line.y1 >= gridStart - 2 && line.y1 <= gridEnd + 2;
    })
    .map((line) => (rowsLayout ? line.x1 : line.y1))
    .sort((a, b) => a - b);
  const unique = [];
  edges.forEach((value) => {
    if (!unique.length || value - unique[unique.length - 1] > 1.5) unique.push(value);
  });
  return unique;
}

/** Splits a cell's fragments into its small labels (code and room) and its large text. */
function splitCellText(cellItems, cellStart, cellEnd, rowsLayout) {
  const tallest = Math.max(...cellItems.map((item) => item.height));
  const shortest = Math.min(...cellItems.map((item) => item.height));
  if (tallest < shortest * 1.6) {
    return { uniform: true, lines: linesOf(cellItems) };
  }
  const small = cellItems.filter((item) => item.height < tallest * 0.6);
  const large = cellItems.filter((item) => item.height >= tallest * 0.6);
  const middle = (cellStart + cellEnd) / 2;
  const smallLines = [];
  [...small]
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .forEach((item) => {
      const last = smallLines[smallLines.length - 1];
      if (last && Math.abs(last.y - item.y) <= Math.max(1.5, item.height * 0.45)) last.items.push(item);
      else smallLines.push({ y: item.y, items: [item] });
    });
  // On the first line of small text, the fragment on the right half (or shaped like a room) is the room.
  let room = '';
  const codeLines = [];
  smallLines.forEach((line, lineIndex) => {
    const parts = line.items.sort((a, b) => a.x - b.x);
    if (lineIndex === 0 && parts.length > 1) {
      const last = parts[parts.length - 1];
      const position = rowsLayout ? centreX(last) : centreY(last);
      if (position > middle || ROOM_PATTERN.test(last.text)) {
        room = last.text;
        parts.pop();
      }
    } else if (lineIndex === 0 && parts.length === 1 && ROOM_PATTERN.test(parts[0].text) && (rowsLayout ? parts[0].x : parts[0].y) > middle) {
      room = parts[0].text;
      parts.pop();
    }
    if (parts.length) codeLines.push(parts.map((part) => part.text).join(' '));
  });
  return {
    uniform: false,
    code: joinWrapped(codeLines),
    room,
    main: joinWrapped(linesOf(large))
  };
}

/**
 * Rebuilds one timetable from the fragments around one group of day labels.
 * `region` limits the fragments to the part of the page this timetable occupies.
 */
function buildTimetable(page, group, region, context) {
  const warnings = [];
  const items = page.items.filter((item) => !item.rotated && centreY(item) >= region.top && centreY(item) < region.bottom);
  const dayAnchors = group.anchors;
  const anchorItems = new Set(dayAnchors.map((anchor) => anchor.item));
  const rowsLayout = group.orientation === 'rows';
  const dayOrder = dayAnchors.map((anchor) => anchor.day);

  // Along the day axis: one band per day.
  const dayCentres = dayAnchors.map((anchor) => (rowsLayout ? centreY(anchor.item) : centreX(anchor.item)));
  const dayBands = bandsFor(dayCentres).map((band, index) => ({ ...band, day: dayAnchors[index].day }));
  const dayAxisStart = dayBands[0].start;
  const dayAxisEnd = dayBands[dayBands.length - 1].end;

  // The label edge: the day labels' column (rows layout) or row (columns layout).
  const labelEdge = rowsLayout
    ? Math.max(...dayAnchors.map((anchor) => anchor.item.x + anchor.item.width))
    : Math.max(...dayAnchors.map((anchor) => anchor.item.y + anchor.item.height));

  // Header fragments sit before the first day band and hold a period number, a time or a break name.
  const headerItems = items.filter((item) => {
    if (anchorItems.has(item)) return false;
    if (!(PERIOD_NUMBER.test(item.text) || TIME_RANGE.test(item.text) || BREAK_WORDS.test(item.text))) return false;
    if (rowsLayout) return centreY(item) < dayAxisStart && item.x > labelEdge - 2;
    return centreX(item) < dayAxisStart && centreY(item) > labelEdge;
  });
  const periodAxisValue = (item) => (rowsLayout ? centreX(item) : centreY(item));
  let periodGroups = mergeHeaderClusters(cluster(headerItems.map((item) => ({ value: periodAxisValue(item), item })), rowsLayout ? 18 : 8));

  // Body fragments: inside the day bands and past the label edge.
  const bodyItems = items.filter((item) => {
    if (anchorItems.has(item) || headerItems.includes(item)) return false;
    const dayValue = rowsLayout ? centreY(item) : centreX(item);
    if (dayValue < dayAxisStart || dayValue >= dayAxisEnd) return false;
    return rowsLayout ? item.x >= labelEdge - 2 : item.y >= labelEdge - 2;
  });

  if (periodGroups.length < 2) {
    periodGroups = cluster(bodyItems.map((item) => ({ value: periodAxisValue(item), item })), rowsLayout ? 24 : 10);
    warnings.push('No period numbers or times were found in the PDF, so the periods were worked out from where the lessons sit. Check the period times before publishing.');
  }

  const periodBands = bandsFor(periodGroups.map((groupItem) => groupItem.centre));
  const sortedGroups = periodGroups.map((periodGroup, index) => ({ periodGroup, band: periodBands[index] })).sort((a, b) => a.band.centre - b.band.centre);
  const periods = sortedGroups.map(({ periodGroup }, index) => {
    const texts = periodGroup.members.map((member) => member.item.text);
    const times = parseTimeRange(texts.join(' '));
    const numberText = texts.find((text) => PERIOD_NUMBER.test(text));
    const breakText = texts.find((text) => BREAK_WORDS.test(text) && !TIME_RANGE.test(text));
    const number = numberText ? Number(numberText.match(PERIOD_NUMBER)[1]) : null;
    return {
      id: `p${index + 1}`,
      label: breakText ? titleCase(breakText.replace(/[!]+/g, '')) || 'Break' : number !== null ? `Period ${number}` : `Period ${index + 1}`,
      start: times ? times.start : '',
      end: times ? times.end : '',
      isBreak: Boolean(breakText)
    };
  });
  const sortedPeriodBands = sortedGroups.map(({ band }) => band);
  const gridStart = sortedPeriodBands[0].start;
  const gridEnd = sortedPeriodBands[sortedPeriodBands.length - 1].end;

  // Cells: from the drawn borders when the PDF has them, otherwise one cell per period.
  const cells = [];
  let usedBorders = 0;
  dayBands.forEach((dayBand) => {
    const inDay = bodyItems.filter((item) => {
      const value = rowsLayout ? centreY(item) : centreX(item);
      return value >= dayBand.start && value < dayBand.end;
    });
    const edges = page.lines.length ? cellEdgesForDay(page, rowsLayout, dayBand.centre, gridStart, gridEnd) : [];
    let spans;
    if (edges.length >= 3) {
      usedBorders += 1;
      spans = edges.slice(1).map((end, index) => ({ start: edges[index], end }));
    } else {
      spans = sortedPeriodBands.map((band) => ({ start: band.start, end: band.end }));
    }
    spans.forEach((span) => {
      const covered = periods.filter((period, index) => sortedPeriodBands[index].centre > span.start && sortedPeriodBands[index].centre < span.end);
      if (!covered.length) return;
      const cellItems = inDay.filter((item) => {
        const value = periodAxisValue(item);
        return value > span.start && value < span.end;
      });
      if (!cellItems.length) return;
      if (covered.every((period) => period.isBreak)) return;
      cells.push({ day: dayBand.day, periodIds: covered.filter((period) => !period.isBreak).map((period) => period.id), items: cellItems, span });
    });
  });

  // Title: text above the grid that is not part of it.
  const gridTop = rowsLayout ? Math.min(...headerItems.map((item) => item.y), dayAxisStart) : Math.min(...dayAnchors.map((anchor) => anchor.item.y));
  const titleItems = items.filter((item) => !anchorItems.has(item) && !headerItems.includes(item) && !bodyItems.includes(item) && centreY(item) < gridTop);
  const titleText = linesOf(titleItems).join(' ');
  const teacherMatch = titleText.match(/^\s*(?:teacher|teachers|staff|educator)\s*[:-]?\s+(.+)$/i);

  const missingDays = dayOrder.length < 5 && dayOrder.every((day) => WEEK_DAYS.includes(day)) ? WEEK_DAYS.filter((day) => !dayOrder.includes(day)) : [];
  if (missingDays.length) warnings.push(`No row or column was found for ${missingDays.join(', ')}.`);
  if (periods.some((period) => !period.isBreak && (!period.start || !period.end))) {
    warnings.push('Some periods have no times printed in the PDF. Add the times before publishing if you want the "now" highlight.');
  }
  if (page.lines.length && usedBorders < dayBands.length) {
    warnings.push('The cell borders could not be read for every day, so double lessons on those days may show in one period only.');
  }

  const base = {
    pageNumber: page.pageNumber,
    orientation: group.orientation,
    title: titleText,
    dayOrder,
    periods,
    warnings
  };

  // ----- Teacher timetable: each cell names the class(es) -----
  const splitCells = cells.map((cell) => ({ ...cell, text: splitCellText(cell.items, cell.span.start, cell.span.end, rowsLayout) }));
  const classLike = splitCells.filter((cell) => !cell.text.uniform && cell.text.main && cell.text.main.split('/').every((token) => CLASS_TOKEN.test(token.trim())));
  const looksLikeTeacher = Boolean(teacherMatch) || (splitCells.length > 0 && classLike.length >= splitCells.length * 0.6);

  if (looksLikeTeacher) {
    const legend = context.legend || DEFAULT_CODE_LEGEND;
    const teacherName = teacherMatch ? titleCase(teacherMatch[1]) : titleCase(titleText);
    const staffMatch = matchStaff(teacherName, context.staff || []);
    const days = dayOrder.reduce((map, day) => {
      map[day] = {};
      return map;
    }, {});
    const unknownCodes = new Set();
    const classTokens = new Set();
    let lessonCount = 0;
    splitCells.forEach((cell) => {
      const text = cell.text.uniform ? { code: '', room: '', main: cell.text.lines.join('/') } : cell.text;
      const classes = text.main
        .split('/')
        .map((token) => token.replace(/\s+/g, '').toUpperCase())
        .filter(Boolean);
      const expanded = expandCode(text.code, legend);
      expanded.unknown.forEach((code) => unknownCodes.add(code));
      classes.forEach((token) => classTokens.add(token));
      cell.periodIds.forEach((periodId, index) => {
        days[cell.day][periodId] = {
          code: text.code,
          subject: codeLabel(text.code, legend),
          subjects: expanded.subjects,
          classes,
          room: text.room,
          span: cell.periodIds.length,
          part: index + 1
        };
      });
      lessonCount += 1;
    });
    if (unknownCodes.size) warnings.push(`Codes not in the code legend, shown as printed: ${[...unknownCodes].join(', ')}.`);
    return {
      ...base,
      kind: 'teacher',
      ownerName: teacherName,
      teacherUid: staffMatch ? staffMatch.uid : '',
      days,
      lessonCount,
      classTokens: [...classTokens].sort(),
      codes: [...new Set(splitCells.map((cell) => cell.text.code).filter(Boolean))]
    };
  }

  // ----- Class timetable: each cell names the subject -----
  const days = dayOrder.reduce((map, day) => {
    map[day] = {};
    return map;
  }, {});
  const unmatched = new Set();
  let lessonCount = 0;
  splitCells.forEach((cell) => {
    const lines = cell.text.uniform ? cell.text.lines : [cell.text.main, cell.text.code, cell.text.room].filter(Boolean);
    const lesson = interpretCell(lines);
    if (!lesson || lesson.isBreak) return;
    const { isBreak, ...stored } = lesson;
    if (!cell.text.uniform && cell.text.room && !stored.room) stored.room = cell.text.room;
    cell.periodIds.forEach((periodId, index) => {
      days[cell.day][periodId] = { ...stored, span: cell.periodIds.length, part: index + 1 };
    });
    lessonCount += 1;
    if (!lesson.matched) unmatched.add(lesson.subject);
  });
  if (unmatched.size) warnings.push(`Not in the portal's subject list, kept exactly as printed: ${[...unmatched].join(', ')}.`);
  const classMatch = matchClass(titleText, context.classes || []);
  const className = classMatch ? classMatch.name : guessClassName(titleText);
  if (!classMatch) {
    warnings.push(className ? `Class "${className}" was read from the PDF but no portal class has that name. Choose the class below.` : 'The class name could not be read from the PDF. Choose the class below.');
  }
  return { ...base, kind: 'class', className, classId: classMatch ? classMatch.id : '', days, lessonCount };
}

/**
 * Turns the positioned text of each page into timetables.
 *   pages    output of extractPdfPages()
 *   context  { classes, staff, legend } used to recognise classes, teachers and codes
 * Returns { timetables: [...], problems: [...] }.
 */
export function parseTimetablePages(pages, context = {}) {
  const timetables = [];
  const problems = [];
  const fullContext = { classes: [], staff: [], legend: DEFAULT_CODE_LEGEND, ...(Array.isArray(context) ? { classes: context } : context) };
  pages.forEach((page) => {
    const pageWithLines = { ...page, lines: page.lines || [] };
    if (!page.items.length) {
      problems.push(`Page ${page.pageNumber} has no text. It may be a scanned image; export the timetable from aSc as a PDF instead of scanning it.`);
      return;
    }
    const groups = findDayGroups(page.items);
    if (!groups.length) {
      problems.push(`Page ${page.pageNumber}: no day labels (Day 1 to Day 7, or Monday to Friday) were found, so it was skipped.`);
      return;
    }
    const ordered = [...groups].sort((a, b) => Math.min(...a.anchors.map((anchor) => anchor.item.y)) - Math.min(...b.anchors.map((anchor) => anchor.item.y)));
    ordered.forEach((group, index) => {
      const lastDay = group.anchors[group.anchors.length - 1].item;
      const firstDay = group.anchors[0].item;
      const rowStep = group.anchors.length > 1 ? (lastDay.y - firstDay.y) / (group.anchors.length - 1) : 40;
      const previous = ordered[index - 1];
      const top = group.orientation === 'rows' && previous ? previous.anchors[previous.anchors.length - 1].item.y + rowStep / 2 + 1 : -Infinity;
      const bottom = group.orientation === 'rows' && ordered[index + 1] ? lastDay.y + lastDay.height + rowStep / 2 : Infinity;
      try {
        const timetable = buildTimetable(pageWithLines, group, { top, bottom }, fullContext);
        if (timetable.lessonCount === 0 && timetable.kind === 'class') {
          problems.push(`Page ${page.pageNumber}: a timetable grid was found but no lessons could be read from it.`);
        } else {
          timetables.push(timetable);
        }
      } catch (error) {
        problems.push(`Page ${page.pageNumber}: ${error.message}`);
      }
    });
  });
  return { timetables, problems };
}

/** Re-expands every lesson of parsed teacher timetables after the code legend changes. */
export function applyLegend(timetables, legend) {
  return timetables.map((timetable) => {
    if (timetable.kind !== 'teacher') return timetable;
    const days = {};
    Object.entries(timetable.days).forEach(([day, periodsOfDay]) => {
      days[day] = {};
      Object.entries(periodsOfDay).forEach(([periodId, lesson]) => {
        days[day][periodId] = { ...lesson, subject: codeLabel(lesson.code, legend), subjects: expandCode(lesson.code, legend).subjects };
      });
    });
    return { ...timetable, days };
  });
}

/** Every code in the parsed timetables split into its parts, with how often each appears. */
export function codesInUse(timetables) {
  const counts = {};
  timetables
    .filter((timetable) => timetable.kind === 'teacher')
    .forEach((timetable) => {
      Object.values(timetable.days).forEach((periodsOfDay) => {
        Object.values(periodsOfDay).forEach((lesson) => {
          if (lesson.part !== 1) return;
          expandCode(lesson.code).parts.forEach((part) => {
            counts[part.base] = (counts[part.base] || 0) + 1;
          });
        });
      });
    });
  return Object.entries(counts)
    .map(([code, count]) => ({ code, count }))
    .sort((a, b) => a.code.localeCompare(b.code));
}

/**
 * Builds class timetables from teacher timetables.
 *   teacherTables  teacher timetables from parseTimetablePages(), each with ownerName and
 *                  optionally displayName (the staff account name to show) and teacherSubjects
 *                  (the subjects on that teacher's portal profile)
 *   classMap       { "8A": classId, "12": classId } from the import screen
 *   classes        the portal classes (for names)
 * Returns { [classId]: { classId, className, dayOrder, periods, days } }.
 *
 * A lesson taught to "10A/10C/10E/10B" appears on all four class timetables. When several
 * teachers have the same class at the same time (an elective block or a split class), the
 * class timetable cell lists every option with its teacher and room.
 */
export function buildClassTimetables(teacherTables, classMap, classes) {
  const classById = new Map(classes.map((item) => [item.id, item]));
  const result = {};
  teacherTables.forEach((table) => {
    const teacherName = table.displayName || table.ownerName;
    Object.entries(table.days).forEach(([day, periodsOfDay]) => {
      Object.entries(periodsOfDay).forEach(([periodId, lesson]) => {
        lesson.classes.forEach((token) => {
          const classId = classMap[token];
          if (!classId) return;
          if (!result[classId]) {
            const classRecord = classById.get(classId);
            result[classId] = {
              classId,
              className: classRecord ? classRecord.name : token,
              dayOrder: table.dayOrder,
              periods: table.periods,
              days: table.dayOrder.reduce((map, dayName) => {
                map[dayName] = {};
                return map;
              }, {})
            };
          }
          const target = result[classId];
          if (!target.days[day]) target.days[day] = {};
          // The teacher's own subject within a block, when their staff profile names exactly one of the block's subjects.
          const ownSubjects = (table.teacherSubjects || []).filter((subject) => (lesson.subjects || []).includes(subject));
          const option = {
            code: lesson.code,
            subject: lesson.subject,
            subjects: lesson.subjects,
            teacherSubject: ownSubjects.length === 1 ? ownSubjects[0] : '',
            teacherName,
            teacherUid: table.teacherUid || '',
            room: lesson.room,
            classes: lesson.classes
          };
          const existing = target.days[day][periodId];
          if (!existing) {
            target.days[day][periodId] = { ...option, span: lesson.span, part: lesson.part, options: [option] };
          } else if (!existing.options.some((item) => item.teacherName === teacherName && item.code === option.code)) {
            existing.options.push(option);
            const codes = [...new Set(existing.options.map((item) => item.code))];
            const allSubjects = [...new Set(existing.options.flatMap((item) => item.subjects))];
            existing.code = codes.join(' + ');
            existing.subjects = allSubjects;
            existing.subject = codes.length === 1 ? existing.options[0].subject : allSubjects.length > 3 ? 'Elective block' : allSubjects.join(' / ') || codes.join(' + ');
            existing.teacherName = existing.options.length > 2 ? `${existing.options.length} teachers` : existing.options.map((item) => item.teacherName).join(' & ');
            existing.room = [...new Set(existing.options.map((item) => item.room).filter(Boolean))].join(', ');
          }
        });
      });
    });
  });
  // Cells with one teacher keep the plain lesson shape (subject, teacherName, room).
  Object.values(result).forEach((timetable) => {
    Object.values(timetable.days).forEach((periodsOfDay) => {
      Object.values(periodsOfDay).forEach((cell) => {
        if (cell.options.length === 1) delete cell.options;
      });
    });
  });
  return result;
}

/** Reads a timetable PDF and returns the timetables found in it, ready for review. */
export async function parseTimetablePdf(file, context, onProgress) {
  const pages = await extractPdfPages(file, onProgress);
  const result = parseTimetablePages(pages, context);
  return { ...result, pageCount: pages.length };
}
