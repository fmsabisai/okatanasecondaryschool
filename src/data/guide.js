import GUIDES from './guide.json';

/** Videos, animated pictures and the presentation are kept at GitHub, where they cost no traffic of the school's free plan. */
const HERE = typeof window !== 'undefined' && /github\.io$/.test(window.location.hostname);
export const MEDIA = HERE ? `${import.meta.env.BASE_URL}media/` : 'https://fmsabisai.github.io/okatanasecondaryschool/media/';

/** Who reads the guide, and which guides belong to them, the most useful first. */
export const READERS = [
  { id: 'all', name: 'Everybody', hint: 'All guides', guides: GUIDES.map((guide) => guide.id) },
  { id: 'teacher', name: 'Teacher', hint: 'Harvest sheet, marks, attendance', guides: ['first-sign-in', 'marks', 'teacher', 'chat', 'email', 'tour', 'website', 'tate-pasi'], pdf: 'teacher' },
  { id: 'parent', name: 'Parent', hint: 'Marks and messages on your phone', guides: ['parent', 'chat', 'marks', 'website', 'tour', 'tate-pasi'], pdf: 'parent' },
  { id: 'learner', name: 'Learner or LRC', hint: 'Timetable, tasks, marks', guides: ['learner', 'chat', 'tate-pasi', 'website', 'tour'], pdf: 'learner' },
  { id: 'principal', name: 'Principal and office', hint: 'Record sheets, staff, codes, notices', guides: ['principal', 'staff', 'marks', 'demo', 'first-sign-in', 'chat', 'email', 'website', 'tour', 'tate-pasi'], pdf: 'principal' },
  { id: 'hostel', name: 'Hostel staff', hint: 'Roll call, leave, rooms', guides: ['hostel', 'chat', 'email', 'tour', 'tate-pasi'], pdf: 'hostel' },
  { id: 'tester', name: 'Demo tester', hint: 'Try everything with a demo card', guides: ['demo', 'marks', 'staff', 'parent', 'learner', 'teacher', 'hostel', 'tate-pasi'], pdf: 'demo' }
];

export const ROLE_NAMES = { everybody: 'For everybody', teacher: 'For teachers', parent: 'For parents', learner: 'For learners', principal: 'For the principal', hostel: 'For the hostel', staff: 'For all staff' };

/** Booklets to print or to send. `who` is the reader they are made for. */
export const BOOKLETS = [
  { id: 'teacher', name: 'Booklet for teachers', text: 'First sign-in, tasks and marks, attendance, messages and the record sheet.' },
  { id: 'parent', name: 'Booklet for parents', text: 'Marks, attendance, messages and hostel leave on your phone.' },
  { id: 'learner', name: 'Booklet for learners and the LRC', text: 'Timetable, handing in work, marks, and the page of the LRC.' },
  { id: 'principal', name: 'Booklet for the principal and the office', text: 'Staff who leave or join, codes for teachers, notices and the demo mode.' },
  { id: 'hostel', name: 'Booklet for the hostel', text: 'Roll call, leave, rooms and beds.' },
  { id: 'email', name: 'Booklet for school email', text: 'Okatana Mail on the web and on a Windows computer.' },
  { id: 'demo', name: 'Demo mode: who does what', text: 'The role of every practice user and what each tester should try.' }
];

export const QUESTIONS = [
  { q: 'Can I move Tate Pasi?', a: 'Yes. Drag him to any place. Click him with the right mouse button, or hold him with your finger on a phone, to open his menu: pin him, make him smaller, hide him, let him read the page to you, or play tic-tac-toe.', who: ['teacher', 'parent', 'learner', 'principal', 'hostel'] },
  { q: 'I forgot my password. What now?', a: 'On the sign-in page, press "Forgot password" and type your username. If you added a Google email, a link comes to it. Otherwise ask the school office: 065 221 310.', who: ['teacher', 'parent', 'learner', 'principal', 'hostel'] },
  { q: 'What is the default password?', a: 'For the first sign-in every teacher uses the username default_teacher and the password Default123!! (capital D, two exclamation marks). It only opens the page where you type your personal code. After that you choose your own password.', who: ['teacher', 'principal'] },
  { q: 'A teacher left, and nobody is recruited yet.', a: 'In "Staff members", press the name, then "Left the school" and "Awaiting a replacement". The website shows the position as open. When the new person comes, press "Add the replacement" under "Positions".', who: ['principal'] },
  { q: 'The government removed a position.', a: 'In "Staff members", choose "Left the school" and "Position removed", or open the position under "Positions" and change it. It is kept there as no longer existing. Give its lessons to other teachers under "Timetables".', who: ['principal'] },
  { q: 'Where do I get my personal code?', a: 'The principal emails it to your okatanass.com address. Look in the spam folder too. If it is not there, ask for a new one; the old code then stops working.', who: ['teacher'] },
  { q: 'I entered marks, but the parents do not see them.', a: 'Families see a mark as soon as it is saved. Look whether "Saved" stands above the harvest sheet, whether the class is connected to a class of the school (Class details), and whether the office has linked the parent to the child.', who: ['teacher', 'parent', 'learner'] },
  { q: 'I made a mistake in a mark.', a: 'Correct it in the same place. The family sees the new mark at once. If the record sheet was fed already, press "Feed again".', who: ['teacher'] },
  { q: 'What is the harvest sheet?', a: 'The list of everything you mark in a year: as many tasks, tests and projects as you like. It starts with the assessments that NIED asks for. Give the ones that count a letter (a, b, c and so on), then press "Feed the record sheet".', who: ['teacher'] },
  { q: 'Can I use another assessment for a letter of the record sheet?', a: 'Yes, at any time. Choose the letter above the other assessment in the harvest sheet, then press "Feed again". Marks that are out of another total are converted.', who: ['teacher'] },
  { q: 'Our school calculates a mark in another way than NIED. Where do we set that?', a: 'The principal opens "Assessment record sheets", chooses the subject and grade, changes the numbers under "How the marks are calculated" and presses "Save for the whole school". All teachers of that subject and grade have it at once. To let an assistant do it, give that person the position Deputy Principal or Principal\'s Assistant under "Accounts" or "Staff members".', who: ['principal'] },
  { q: 'Why can I not change the columns of the record sheet?', a: 'It is the official document that you hand in at the end of the year, so its columns are those of NIED. How the marks are calculated is decided once for the whole school, by the principal, the Deputy Principal or the Principal\'s Assistant.', who: ['teacher', 'principal'] },
  { q: 'A learner was absent for the test. Do I type a zero?', a: 'No. Tick "Absent" next to the name. A zero would count as a mark.', who: ['teacher'] },
  { q: 'I have two children at the school.', a: 'You need only one account. Choose the child at the top of the page. If a child is missing, ask the school office to link it to your account.', who: ['parent'] },
  { q: 'How does a parent or a learner get an account?', a: 'The school office makes the accounts and gives you the username and the first password.', who: ['parent', 'learner'] },
  { q: 'How much data does a video use?', a: 'The size stands under every video. The pictures use much less: a whole guide with pictures needs less than one photo from a phone camera.', who: ['teacher', 'parent', 'learner', 'principal', 'hostel'] },
  { q: 'Can I break something in the demo mode?', a: 'No. The demo has its own database with invented people. Real learners, teachers and marks are not touched, and the principal can set the demo back to the start.', who: ['tester', 'principal'] },
  { q: 'Where do I get a demo password?', a: 'From the principal. In the Principal\'s Hub, "Demo mode" prints a card for every practice user.', who: ['tester'] },
  { q: 'I cannot sign in to my school email.', a: 'Type only the first part of your address, without "@okatanass.com". If you forgot the password, the school office can set a new one.', who: ['teacher', 'principal', 'hostel'] }
];

/** Guides whose film, pictures and booklet were made before the harvest sheet. They show the principal approving marks. */
const BEFORE_HARVEST = ['tour', 'marks', 'teacher', 'parent', 'learner', 'principal'];
export const newsOf = (id) => (BEFORE_HARVEST.includes(id) ? 'The film, the pictures and the booklet still show the principal approving marks. That step is gone: families see a mark as soon as the teacher saves it. Teachers now keep all marks of a class in the harvest sheet, and hand in the record sheet at the end of the year. A new film follows.' : '');
export const guideById = (id) => GUIDES.find((guide) => guide.id === id);
export { GUIDES };

const fold = (text) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
/** Finds guides, steps and questions that hold all words of the search. */
export function searchGuide(text) {
  const words = fold(text).split(/[^a-z0-9]+/).filter((word) => word.length > 1);
  if (!words.length) return null;
  const has = (value) => { const line = fold(value); return words.every((word) => line.includes(word)); };
  const steps = [];
  GUIDES.forEach((guide) => guide.chapters.forEach((chapter, c) => chapter.steps.forEach((step, s) => {
    if (has(`${guide.title} ${chapter.title} ${step.t}`)) steps.push({ guide, chapter, step, at: `${c + 1}-${s + 1}` });
  })));
  return {
    guides: GUIDES.filter((guide) => has(`${guide.title} ${guide.about} ${ROLE_NAMES[guide.role]} ${guide.chapters.map((chapter) => chapter.title).join(' ')}`)),
    steps: steps.slice(0, 12),
    questions: QUESTIONS.filter((item) => has(`${item.q} ${item.a}`))
  };
}

/** What Tate Pasi answers to questions about the portal, each with the guide that shows it. */
const ANSWERS = [
  { ask: /(what|who).*(your name|are you)|tate ?pasi/i, text: 'I am Tate Pasi, the helper of Okatana Secondary School. Ask me about the school or the portal.' },
  { ask: /demo|practice user|test(ing)? mode/i, text: 'In demo mode you can try the whole portal with invented people. The principal switches it on in the Principal\'s Hub and gives you a card with a username and a password.', to: 'demo' },
  { ask: /(personal|my).*code|first (sign|log)[ -]?in|default_teacher|(make|create|new).*(teacher )?account/i, text: 'Teachers: the principal emails a personal code to your okatanass.com address. Sign in with the username default_teacher and the password Default123!!, type your code, and make your own account.', to: 'first-sign-in' },
  { ask: /(position|post|vacan|advertis|recruit)/i, text: 'Nobody recruited yet? The principal opens "Staff members", presses the name, and chooses "Left the school" and then "Awaiting a replacement". The position stays open on the website until the new person is added under "Positions". A position that the government took away is marked as "Position removed" there.', to: 'staff' },
  { ask: /(teacher|staff|somebody|someone).*(left|leaves?|resign|retire|replace)|replace(ment)?.*(teacher|staff)|(add|new).*(staff|position)/i, text: 'The principal opens "Staff members" in the Principal\'s Hub, presses the name, and chooses "Add a replacement". The website, the class and the timetables then show the new person.', to: 'staff' },
  { ask: /(move|drag|pin|hide|menu).*(you|tate ?pasi)|(you|tate ?pasi).*(move|drag|pin|hide|menu)/i, text: 'You can drag me anywhere. Click me with the right mouse button, or hold me with your finger, and my menu opens: there you can pin me, hide me, let me read the page, or play tic-tac-toe with me.', to: 'tate-pasi' },
  { ask: /live chat|chat room|staff room/i, text: 'Open "Live chat" in your portal. There are rooms for the whole school, the staff, parents, the hostel and each class. For something private use "Messages".', to: 'chat' },
  { ask: /(how|who|where|change|set).*(calculat|weight|count as)|calculat.*(mark|sheet)/i, text: 'How marks are calculated is set once for the whole school. The principal, the Deputy Principal or the Principal\'s Assistant opens "Assessment record sheets", chooses the subject and grade, changes the numbers and presses "Save for the whole school".', to: 'principal' },
  { ask: /harvest|feed.*sheet|sheet.*feed|(which|assign|choose|change).*letter|letter.*(a|b|c)\b/i, text: 'The harvest sheet is in each of your classes, under "My subject classes". Add as many assessments as you like, and choose the letter above each one that counts. Then press "Feed the record sheet".', to: 'teacher' },
  { ask: /(approve|send back|receive|hand in|submit).*(mark|sheet)|(mark|sheet).*(approve|approval|hand|submit)/i, text: 'Marks need no approval: families see them as soon as a teacher saves them. At the end of the year the teacher opens the record sheet of the class and presses "Hand in to the principal". The principal finds it under "Record sheets handed in".', to: 'teacher' },
  { ask: /^(?!.*(20\d\d|national|rank)).*((parent|mother|father|my child|see|find|look).*(\bmarks?\b|results?\b)|(\bmarks?\b|results?\b).*(parent|see|child))/i, text: 'In the Family Hub, open "Test results & feedback". "Marks" shows each mark as soon as the teacher saves it, and "Final results" the official result at the end of the year.', to: 'parent' },
  { ask: /(enter|type|give|add|put|capture|save|write).*\bmarks?\b|(make|create|give|set|add).*(topic task|topic test|\btask|project|investigation)/i, text: 'Teachers: open your class under "My subject classes", then "Harvest sheet", and type the marks. For work that learners hand in online, use "Tasks & online grading"; its marks can be taken into the harvest sheet. Families see a mark as soon as it is saved.', to: 'marks' },
  { ask: /record sheet|nied/i, text: 'The record sheet of each class is filled from its harvest sheet with one click, and handed in to the principal at the end of the year. Empty NIED sheets of every subject are under "Assessment record sheets", ready to print.', to: 'teacher' },
  { ask: /(take|do|mark|enter).*(attendance|register)|attendance.*(teacher|class)/i, text: 'Teachers: open "Attendance", press "Mark all present", change only the learners who are absent, late or excused, and press "Save register".', to: 'teacher' },
  { ask: /\bhand(ing)? (it |my work |work |homework )?in\b|submit.*(work|task|homework|essay)|homework|upload.*(work|photo)/i, text: 'Learners: open "Tasks & submissions" in the Family Hub. Type your answer or add a photo of your book, then press "Hand in".', to: 'learner' },
  { ask: /(ask|apply|request|get).*leave|leave.*hostel/i, text: 'Parents ask for hostel leave in the Family Hub under "Hostel & leave": the days, the reason, and who collects the child. The hostel staff answer there.', to: 'parent' },
  { ask: /roll ?call/i, text: 'Hostel staff open "Roll call" in the Hostel Hub, press "Everybody else is here", change who is missing, and press "Save roll call".', to: 'hostel' },
  { ask: /(school|okatana|staff|my).*(e-?mail|mailbox)|e-?mail.*(open|read|write|password|sign|log)/i, text: 'Staff open okatanass.com/mail and sign in with the first part of their address and their email password. If you forgot it, the school office can set a new one.', to: 'email' },
  { ask: /\bguides?\b|\bvideos?\b|tutorial|how.*(use|work).*portal/i, text: 'Our guide has short videos, pictures of every step and booklets to print, for teachers, parents, learners, the principal and the hostel.', to: '' }
];
export function guideAnswer(question) {
  const found = ANSWERS.find((item) => item.ask.test(question));
  if (!found) return null;
  const guide = found.to && guideById(found.to);
  return { answered: true, reason: 'guide', text: found.text, sources: [], link: found.to === undefined ? null : { to: guide ? `/guide/${guide.id}` : '/guide', label: guide ? `Show me: ${guide.title}` : 'Open the guide' } };
}
