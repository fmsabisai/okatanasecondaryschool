/** What each kind of user does in the portal. Used by the demo mode, its cards and the guide. */
export const PEOPLE = [
  {
    id: 'principal', name: 'Principal', place: "Principal's Hub", color: '#10294d',
    does: 'Receives the record sheets at the end of the year, manages the staff, accounts, notices and timetables, and teaches too.',
    tries: ['Open "Record sheets handed in", look at English 8A and receive it.', 'Open "Assessment record sheets", choose Mathematics Grade 8 and change what a mark counts. Then go back to NIED.', 'Open "Staff members", then "Positions", and add the replacement for the open position.', 'Finish the draft of the new secretary and publish it.', 'Write a notice for the notice board.']
  },
  {
    id: 'admin', name: 'School office', place: 'School administration', color: '#4a5b78',
    does: 'Makes accounts, links parents to learners and keeps classes and timetables up to date.',
    tries: ['Open "Accounts" and look for a learner.', 'Check which parent is linked to which learner.', 'Change the room of a class.', 'Open "Staff members" and correct the details of a teacher.']
  },
  {
    id: 'teacher', name: 'Teacher', place: 'Teacher Hub', color: '#1b4a8a',
    does: 'Gives tasks and tests, enters marks, takes attendance and writes to parents and learners.',
    tries: ['Open "My subject classes", then your class and "Harvest sheet", and add an assessment with marks.', 'Give it a letter and press "Feed again". Then open the record sheet.', 'Mark the essay that a learner handed in online.', 'Take the attendance of your class.', 'Answer the message of a parent.', 'Add a photo under "My profile" and look at your card on the staff page.']
  },
  {
    id: 'learner', name: 'Learner', place: 'Family Hub', color: '#c98a12',
    does: 'Sees the timetable, tasks, notices and marks, and hands in work online.',
    tries: ['Look at your timetable of today.', 'Hand in the essay online.', 'Open your results and read the comment of the teacher.', 'Press the right mouse button on Tate Pasi, or hold him with your finger, and play tic-tac-toe.']
  },
  {
    id: 'lrc', name: 'LRC member', place: 'Family Hub and LRC page', color: '#8a3ffc',
    does: 'Is a learner with an extra task: has a card on the public LRC page and speaks for the learners.',
    tries: ['Open the LRC page of the website and find your card.', 'Write in the live chat of the whole school.', 'Look at your marks and tasks like every learner.']
  },
  {
    id: 'parent', name: 'Parent', place: 'Family Hub', color: '#1d7a4f',
    does: 'Follows the marks, attendance and notices of their children, and writes to teachers.',
    tries: ['Open the results of your child.', 'Switch to your second child, if you have one.', 'Write to the class teacher.', 'Ask for hostel leave for a boarder.']
  },
  {
    id: 'hostel', name: 'Hostel staff', place: 'Hostel Hub', color: '#a33b2e',
    does: 'Gives beds, takes the roll call and handles leave and incidents.',
    tries: ['Take the roll call of tonight.', 'Look at the leave that a parent asked for.', 'Give a boarder another bed.']
  },
  {
    id: 'starter', name: 'New teacher', place: 'First sign-in', color: '#5c6b82',
    does: 'Signs in the first time with the shared username and a personal code, and makes an own account.',
    tries: ['Sign in, type the personal code, and check that it shows the right teacher.', 'Choose an own username and password.']
  }
];
export const personOf = (id) => PEOPLE.find((item) => item.id === id);
