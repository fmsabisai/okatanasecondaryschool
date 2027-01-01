/* The people of the demo school. All names are invented. */
export const PRINCIPAL = { u: 'demo.principal', name: 'Mr Elias Namwandi', roles: ['principal'], subjects: ['History'] };
export const OFFICE = { u: 'demo.office', name: 'Rauna Kashikola', roles: ['admin'] };
export const HOSTEL = { u: 'demo.hostel', name: 'Taimi Haufiku', roles: ['hostel'] };
const LANG = 'Languages', SCI = 'Mathematics and Natural Sciences', SOC = 'Social Science and Commerce';
const hod = (department) => [{ title: 'Head of Department', department }];
export const TEACHERS = [
  ['Maria Ndeulita', ['Mathematics'], SCI, '8A'], ['Jonas Amadhila', ['Agriculture', 'Life Science'], SCI, '9B'], ['Hilma Kashuupulwa', ['English'], LANG, '10B', hod(LANG)], ['Petrus Endjala', ['Oshindonga'], LANG, ''],
  ['Saima Ngolo', ['Physics', 'Chemistry'], SCI, '11A', hod(SCI)], ['Tuli Hamata', ['Biology', 'Life Science'], SCI, ''], ['Simon Uushona', ['Geography', 'History'], SOC, '', hod(SOC)], ['Anna Kapolo', ['Accounting', 'Entrepreneurship'], SOC, ''],
  ['David Nghipandulwa', ['Computer Science'], SCI, ''], ['Ester Shivute', ['Life Skills'], LANG, '', [{ title: "Principal's Assistant" }]]
].map(([name, subjects, department, classTeacher, designations = []], i) => ({ u: `demo.teacher${i + 1}`, name, subjects, department, classTeacher, designations, roles: ['teacher'] }));
/* Worked at the demo school until a few days ago: her position is open and advertised. Somebody else left long ago, and the position was removed. */
export const FORMER = { u: 'demo.former1', id: 'kauna-hamukwaya', name: 'Kauna Hamukwaya', subjects: ['Home Economics'], department: SCI, classTeacher: '' };
export const REMOVED = { id: 'paulus-nangolo', name: 'Paulus Nangolo', role: 'office', subjects: [], department: '', classTeacher: '', designations: [{ title: 'Librarian' }] };
/* A teacher without an account yet, to try the first sign-in with a personal code. */
export const NEW_TEACHER = { id: 'lahja-mutumbulwa', name: 'Lahja Mutumbulwa', subjects: ['English', 'Oshindonga'], department: LANG, classTeacher: '', schoolEmail: 'demo@okatanass.com' };
const L = (name, className, gender, boarder = false, lrc = '') => ({ name, className, gender, boarder, lrc, roles: ['learner'] });
export const LEARNERS = [L('Tangeni Shilongo', '8A', 'male'), L('Ndahafa Mwandingi', '8A', 'female'), L('Pendapala Iyambo', '8A', 'male', true), L('Hilya Nambahu', '8A', 'female', true), L('Festus Kapenda', '8A', 'male'), L('Naemi Shaanika', '9B', 'female'), L('Immanuel Amukwaya', '9B', 'male', true), L('Magano Shilongo', '10B', 'female'), L('Josef Nekwaya', '11A', 'male'), L('Rejoice Angula', '11A', 'female')].map((l, i) => ({ ...l, u: `demo.learner${i + 1}` }));
export const LRC = [L('Ruusa Nehale', '11A', 'female', false, 'Head Girl'), L('Abed Kalimba', '11A', 'male', true, 'Head Boy'), L('Monika Elago', '10B', 'female', false, 'Sports Officer')].map((l, i) => ({ ...l, u: `demo.lrc${i + 1}` }));
export const PARENTS = [{ u: 'demo.parent1', name: 'Frieda Shilongo', roles: ['parent'], children: ['demo.learner1', 'demo.learner8'] }, { u: 'demo.parent2', name: 'Martin Iyambo', roles: ['parent'], children: ['demo.learner3'] }];
export const CLASSES = [['8A', 8, 'Room 1'], ['9B', 9, 'Room 4'], ['10B', 10, 'Room 7'], ['11A', 11, 'Room 9']];
export const SUBJECTS_OF = { '8A': ['Mathematics', 'English', 'Oshindonga', 'Agriculture', 'Life Science', 'Geography', 'History', 'Computer Science', 'Life Skills'], '9B': ['Mathematics', 'English', 'Oshindonga', 'Agriculture', 'Life Science', 'Geography', 'Entrepreneurship', 'Computer Science', 'Life Skills'], '10B': ['Mathematics', 'English', 'Oshindonga', 'Physics', 'Biology', 'Geography', 'Accounting', 'Home Economics', 'Life Skills'], '11A': ['Mathematics', 'English', 'Oshindonga', 'Physics', 'Chemistry', 'Biology', 'History', 'Accounting', 'Life Skills'] };
export const uidOf = (u) => `demo-${u.slice(5)}`;
export const EVERYBODY = [PRINCIPAL, OFFICE, ...TEACHERS, ...LEARNERS, ...LRC, ...PARENTS, HOSTEL];
