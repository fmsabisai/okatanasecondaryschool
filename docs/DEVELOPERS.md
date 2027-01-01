# Okatana Secondary School — Web Portal & LMS

Public website and learning management system for **Okatana Secondary School** (Ekuku, Okatana · Oshana Region, Namibia).
React 18 + Vite, Firebase (Auth, Firestore, Realtime Database, Hosting — all on the free Spark plan), with a repository layer that can be
switched to a Node.js REST API on Hostinger later without changing the screens.

## What is included

| Area | Where |
| --- | --- |
| Public site: hero carousel, announcements ticker, notice board, interactive timetables, staff directory, LRC, hostel life, extra-curricular, gallery with lightbox, illustrated campus tour with hotspots, live event feed, "people online" counter | `src/pages/public`, `src/components` |
| School assistant (RAG) grounded only in `public/data/school_kb.json` + principal-approved entries | `src/services/ragService.js`, `src/components/RAGChatWidget.jsx` |
| Principal dashboard: live teacher activity feed, pending-grading counts per teacher, append-only audit log, account provisioning (single + CSV bulk), parent–learner links, classes, announcements, timetables, website content, assistant knowledge | `src/pages/portals/PrincipalDashboard.jsx` |
| Teacher portal: activity manager (manual or online submission), mark entry, live gradebook / test series logger, attendance register, class notices, parent messaging, timetable editor, public profile | `src/pages/portals/TeacherPortal.jsx` |
| Learner portal: dashboard with today's timetable, term-by-term test series log, online task submission and feedback, attendance, notices & LRC | `src/pages/portals/LearnerPortal.jsx` |
| Parent portal: child selector, live results and feedback, attendance, private chat with the child's teachers, class announcements | `src/pages/portals/ParentPortal.jsx` |
| Security rules | `firestore.rules`, `database.rules.json` |
| Role → custom-claim sync | `functions/index.js` |
| One-click Windows deploy | `deploy.bat` |

### How a mark reaches the families
Nobody approves marks. Learners and parents see a mark as soon as the teacher saves it.

* Harvest sheet (Teacher Hub, `js/harvest.js` and `js/pages/marks.js`): `hubAssess/{class}` holds the calculation of the record
  sheet (`plan`) and every assessment of the year (`harvest.items`; `col` is the column of the record sheet that it feeds).
  `hubMarks/{class}.m` holds the marks. Each save also writes `learners/{learner}/classMarks/{class}`, which the family reads.
* Feeding: one click takes the marks of the assessments with a letter to the record sheet (`hubMarks/{class}.sheet`, JSON).
  Marks out of another total are converted to whole marks. The sheet never changes by itself; it says when it is behind.
* Record sheet: columns as NIED prints them, no marks can be changed there. Only the calculation, the heading and the paper can.
  At the end of the year the teacher hands it in (`recordSheets/{class}_y`). When the principal receives it, each learner gets
  the final results in `learners/{learner}/reports/{class}_t{term}`.
* Calculation: `calculations/{syllabus}_{grade}` holds what the school decided (weights, terms, examination). Without a document
  the calculation of NIED is used. The principal writes it, and accounts with `calculates: true`, which the positions Deputy
  Principal and Principal's Assistant carry (`setsCalculation()` in `src/services/roles.js`). Teachers see it, and cannot change it.
* Tasks & online grading: `lms.recordGrade()` saves and releases in one step. A task can be taken into the harvest sheet.
* `node demo/harvest.mjs <launcher>` walks through all of this with the real website.

### Teacher Hub
`public/hub` is Teacher Hub (the program of teachers-hub-na.web.app) built for this school. Do not edit it here: it is made from
the repository `teachers-hub` with `node tools/edition.mjs okatana <this folder>/public/hub`. It is shown in a frame by
`src/components/HubFrame.jsx` and uses the account and the database of the portal through `src/services/hubBridge.js`.
The AI drafts run through the teacher's Google account on Teachers Hub.

### Live chat
`src/services/liveChatService.js` explains it. Messages are in the Realtime Database under a random key for each room; only
people who belong in the room can read its key in Firestore. The free plan allows 100 connections at the same time.

### Hostel Hub
Roll call, leave, rooms and beds, incidents and the duty roster: `src/pages/portals/hostel/HostelDesk.jsx`.

### Tests
`npm test` checks the calls to the data layer. `npm run test:rules` checks the security rules with the Firebase emulators (needs Java).

### How the assistant avoids hallucinating
It never generates text. It embeds the knowledge base in the browser (all-MiniLM-L6-v2 via Transformers.js; keyword
BM25 fallback if the model can't load), retrieves the best passage, and only answers if the passage clears a similarity
threshold **and** shares meaningful words with the question. The reply is the passage itself, with its source.
Otherwise it gives the office phone, WhatsApp and email.

### Guide, films and booklets
`src/data/guide.json` holds the words of every guide, `src/pages/public/Guide.jsx` shows them. The films, moving pictures and the PowerPoint
are only in `public/media` of the GitHub repository and are played from GitHub Pages, because the free Firebase plan allows about 360 MB a day.
Pictures of the steps and the booklets are in `public/guide`. `docs/guide/booklets.mjs` makes the booklets, `docs/readme/make.py` the front page.

### Staff portraits
`public/portraits` has a large and a small (`-s`) picture of each teacher; `public/data/staff-photos.json` says whose they are.

### Demo mode
A second Firebase project, `okatana-demo-school`, with invented people. The switch is in the Principal's Hub. Rules: `demo/`.

## First deployment (Windows)

1. Install **Node.js LTS** from nodejs.org.
2. In the [Firebase console](https://console.firebase.google.com/project/okatanasecondaryschool):
   - **Authentication → Sign-in method:** enable *Email/Password*.
   - **Firestore Database:** create the database (production mode).
   - **Realtime Database:** create the database (locked mode). Its URL must be `https://okatanasecondaryschool-default-rtdb.firebaseio.com`.
3. Double-click **`deploy.bat`** (sign in to Firebase when the browser opens). It installs, builds and deploys
   Hosting plus all security rules and indexes. Cloud Storage is **not** needed.
4. Immediately open `https://okatanasecondaryschool.web.app/portal/login`, choose **First-time setup** and create the
   principal account. This tab disappears permanently once used.
5. In the dashboard: add classes → create teacher accounts → import learners → create parents and link them.
6. Optional (needs the Blaze plan): `deploy.bat all` also deploys the Cloud Function that mirrors roles into Auth custom
   claims and disables the sign-in of accounts set to *Disabled*. If your Firestore location is not `nam5`, set
   `FIRESTORE_TRIGGER_REGION` in `functions/.env` first.
7. Connect `www.okatanass.com` under **Hosting → Add custom domain**.

### Large learner imports
Firebase limits account creation from a browser to roughly 100 accounts per hour per network. For a whole intake use
`node scripts/importLearners.mjs learners.csv` (instructions at the top of the file). Keep the service-account key and
the results file private.

## Roles and positions
An account can hold several **roles** (each opens a portal; people with more than one get a portal switcher):

| Role | Can do |
| --- | --- |
| Principal | Everything, plus the audit log, live teacher activity feed and appointing administrators |
| School Administrator | Accounts, classes, LRC, school board, announcements, timetables, website content (cannot create or change principal/administrator accounts or read the audit log) |
| Teacher | Activities, marks, attendance, class notices, parent messages |
| Hostel staff | Boarders list, hostel notices, messages with boarders' parents |
| Parent / Guardian | Linked children's results and attendance, messages to their teachers (and hostel staff for boarders) |
| Learner | Own timetable, marks, tasks, notices (cannot be combined with other roles) |

A teacher who is also a parent simply has both roles ticked. **Positions** (Head of Department with its department,
Deputy Principal, Hostel Matron, Hostel Superintendent, Secretary, ... or any typed title) are shown in the staff
directory and accounts list; they describe a person but do not change permissions.

**LRC:** under *LRC* create portfolios. "Two slots" creates the same portfolio once for girls and once for boys. Add
learners to the LRC, then open a learner's account (Manage) to give them portfolios, a photo and a message. A slot can
only go to a learner of the matching gender, so record each learner's gender. The public LRC page updates immediately.

**School board:** under *School board* add members with position, term and photo; they appear on the public
`/board` page.

## Roles and positions
An account can hold several **roles** (each opens a portal; people with more than one get a portal switcher):

| Role | Can do |
| --- | --- |
| Principal | Everything, plus the audit log, live teacher activity feed and appointing administrators |
| School Administrator | Accounts, classes, LRC, school board, announcements, timetables, website content (cannot create or change principal/administrator accounts or read the audit log) |
| Teacher | Activities, marks, attendance, class notices, parent messages |
| Hostel staff | Boarders list, hostel notices, messages with boarders' parents |
| Parent / Guardian | Linked children's results and attendance, messages to their teachers (and hostel staff for boarders) |
| Learner | Own timetable, marks, tasks, notices (cannot be combined with other roles) |

A teacher who is also a parent simply has both roles ticked. **Positions** (Head of Department with its department,
Deputy Principal, Hostel Matron, Hostel Superintendent, Secretary, ... or any typed title) are shown in the staff
directory and accounts list; they describe a person but do not change permissions.

**LRC:** under *LRC* create portfolios. "Two slots" creates the same portfolio once for girls and once for boys. Add
learners to the LRC, then open a learner's account (Manage) to give them portfolios, a photo and a message. A slot can
only go to a learner of the matching gender, so record each learner's gender. The public LRC page updates immediately.

**School board:** under *School board* add members with position, term and photo; they appear on the public
`/board` page.

## Photos, videos and documents without Cloud Storage
Firebase Cloud Storage now requires the paid Blaze plan, so this site does not use it:

- **Photos** (staff, LRC, hero slides, gallery, live updates, learners' photos of written work) are resized and
  compressed in the browser and saved inside Firestore (free tier: 1 GB, enough for thousands of photos).
- **Videos** are added as YouTube links (can be "Unlisted") or Google Drive links.
- **Worksheets and learners' PDF/Word work** are shared as Google Drive links with sharing set to
  "Anyone with the link".

Google Drive and YouTube links are shown inside the site automatically (`src/utils/media.js`, `src/components/MediaView.jsx`).

## Local development
```
npm install
npm run dev
```

## Content that must come from the school
`public/data/school_kb.json` contains only facts confirmed from okatanass.com and an NBC News report on the 2024
national rankings (each entry lists its source). Hostel routines, boarding rules, fees, sports, STEM and debate details
were **not** published anywhere, so those pages show a "contact the office" message until the principal adds entries
under **Assistant knowledge** in the dashboard. The assistant, Hostel page and Extra-Curricular page pick them up
automatically.

## Moving to Hostinger
See `docs/HOSTINGER_MIGRATION.md`.
