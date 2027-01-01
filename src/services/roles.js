/**
 * Account roles and staff designations.
 *
 * ROLES decide what a person can do (they map to portals and security rules).
 * An account can hold several roles at once, for example a teacher who is also a
 * parent, or a hostel matron who is also a parent. A learner account cannot be
 * combined with other roles.
 *
 * DESIGNATIONS describe a staff member's position (Head of Department, Hostel
 * Matron, Superintendent, ...). They are shown on the staff directory and in the
 * accounts list but do not by themselves grant extra permissions.
 */

export const ROLES = {
  PRINCIPAL: 'principal',
  ADMIN: 'admin',
  TEACHER: 'teacher',
  HOSTEL: 'hostel',
  PARENT: 'parent',
  LEARNER: 'learner',
  DISABLED: 'disabled'
};

export const ROLE_LABELS = {
  principal: 'Principal',
  admin: 'School Administrator',
  teacher: 'Teacher',
  hostel: 'Hostel staff',
  parent: 'Parent / Guardian',
  learner: 'Learner',
  disabled: 'Disabled'
};

export const ROLE_DESCRIPTIONS = {
  principal: 'Everything an administrator can do, plus the audit log, the live teacher activity feed and appointing administrators.',
  admin: 'Manages accounts, classes, LRC, school board, announcements, timetables and website content on behalf of the principal.',
  teacher: 'Activities, marks, attendance, class notices and messages with parents.',
  hostel: 'Boarders list, hostel announcements and messages with boarders’ parents.',
  parent: 'Family Hub: linked children’s timetable, results, tasks, attendance and messages with their teachers.',
  learner: 'Family Hub: own timetable, results, tasks, attendance, notices and messages with their teachers.'
};

/** Portal for each role, in the order a person with several roles is sent to by default. */
export const PORTALS = [
  { role: 'principal', path: '/portal/principal', label: "Principal's Hub" },
  { role: 'admin', path: '/portal/admin', label: 'Administration' },
  { role: 'teacher', path: '/portal/teacher', label: 'Teacher Hub' },
  { role: 'hostel', path: '/portal/hostel', label: 'Hostel Hub' },
  { role: 'parent', path: '/portal/parent', label: 'Family Hub (parent)' },
  { role: 'learner', path: '/portal/learner', label: 'Family Hub (learner)' }
];

export const ROLE_HOME = PORTALS.reduce((map, portal) => {
  map[portal.role] = portal.path;
  return map;
}, {});

/** Roles held by an account. Older accounts that only have a single `role` field are supported. */
export function rolesOf(profile) {
  if (!profile) return [];
  if (Array.isArray(profile.roles) && profile.roles.length) return profile.roles;
  return profile.role ? [profile.role] : [];
}

export function hasRole(profile, role) {
  return rolesOf(profile).includes(role);
}

export function isManager(profile) {
  const roles = rolesOf(profile);
  return roles.includes(ROLES.PRINCIPAL) || roles.includes(ROLES.ADMIN);
}

/** The highest-ranking role, used as the account's main label and default portal. */
export function primaryRole(roles) {
  if (!roles || roles.length === 0) return '';
  if (roles.includes(ROLES.DISABLED)) return ROLES.DISABLED;
  const ordered = PORTALS.map((portal) => portal.role).find((role) => roles.includes(role));
  return ordered || roles[0];
}

export function portalsFor(roles) {
  if (!roles || roles.includes(ROLES.DISABLED)) return [];
  // Learners and parents share one portal, so list each portal path once.
  const seen = new Set();
  return PORTALS.filter((portal) => {
    if (!roles.includes(portal.role) || seen.has(portal.path)) return false;
    seen.add(portal.path);
    return true;
  });
}

export function rolesLabel(roles) {
  return (roles || []).map((role) => ROLE_LABELS[role] || role).join(' · ');
}

/**
 * Checks a role combination before it is saved.
 * Returns an error message, or null when the combination is allowed.
 */
export function validateRoles(roles) {
  if (!roles || roles.length === 0) return 'Choose at least one role.';
  if (roles.includes(ROLES.DISABLED) && roles.length > 1) return 'A disabled account cannot have other roles.';
  if (roles.includes(ROLES.LEARNER) && roles.length > 1) return 'A learner account cannot have other roles.';
  return null;
}

// ---------------------------------------------------------------------------
// Designations
// ---------------------------------------------------------------------------

export const DESIGNATION_GROUPS = [
  {
    id: 'management',
    label: 'School management',
    staffType: 'management',
    options: ['Principal', 'Deputy Principal', 'Head of Department', 'Senior Teacher', 'Subject Head']
  },
  {
    id: 'hostel',
    label: 'Hostel',
    staffType: 'hostel',
    options: ['Hostel Superintendent', 'Hostel Matron', 'Assistant Matron', 'Hostel Supervisor', 'Hostel Institutional Worker']
  },
  {
    id: 'office',
    label: 'Administration office',
    staffType: 'office',
    options: ['School Administrator', 'Secretary', 'Bursar / Accountant', 'Librarian', 'School Counsellor']
  }
];

/** Designations that need a department, e.g. "Head of Department — Languages". */
export const DESIGNATIONS_WITH_DEPARTMENT = ['Head of Department', 'Subject Head'];

export const DEPARTMENTS = [
  'Languages',
  'Mathematics and Natural Sciences',
  'Social Science and Commerce',
  'Technical and Vocational',
  'Life Skills and Physical Education'
];

export function designationLabel(designation) {
  if (!designation) return '';
  return designation.department ? `${designation.title} — ${designation.department}` : designation.title;
}

/**
 * Which section of the public staff directory a person appears in.
 *   management, teaching, hostel, office
 */
export function staffTypeFor(roles, designations = []) {
  const titles = designations.map((designation) => designation.title);
  if (roles.includes(ROLES.PRINCIPAL) || titles.some((title) => ['Principal', 'Deputy Principal', 'Head of Department'].includes(title))) {
    return 'management';
  }
  if (roles.includes(ROLES.TEACHER)) return 'teaching';
  if (roles.includes(ROLES.HOSTEL) || titles.some((title) => DESIGNATION_GROUPS[1].options.includes(title))) return 'hostel';
  return 'office';
}

export const STAFF_TYPE_LABELS = {
  management: 'School management',
  teaching: 'Teaching staff',
  hostel: 'Hostel staff',
  office: 'Administration'
};

// ---------------------------------------------------------------------------
// Gender (learners, LRC portfolios)
// ---------------------------------------------------------------------------

export const GENDERS = [
  { id: 'female', label: 'Female', portfolioLabel: 'Girls' },
  { id: 'male', label: 'Male', portfolioLabel: 'Boys' }
];

export function genderLabel(id) {
  const match = GENDERS.find((gender) => gender.id === id);
  return match ? match.label : 'Not recorded';
}

/** "Sports Officer (Girls)" for a gender-specific portfolio, plain title otherwise. */
export function portfolioLabel(portfolio) {
  if (!portfolio) return '';
  const gender = GENDERS.find((item) => item.id === portfolio.gender);
  return gender ? `${portfolio.title} (${gender.portfolioLabel})` : portfolio.title;
}

// ---------------------------------------------------------------------------
// School board
// ---------------------------------------------------------------------------

export const BOARD_POSITIONS = [
  'Chairperson',
  'Vice-Chairperson',
  'Secretary',
  'Treasurer',
  'Principal (ex officio)',
  'Parent Representative',
  'Teacher Representative',
  'Learner Representative',
  'Community Representative',
  'Additional Member'
];
