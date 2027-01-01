# Migrating from Firebase to a Node.js stack on Hostinger

The screens never call Firebase directly. They call three repositories:

| Repository | Firebase implementation | REST implementation |
| --- | --- | --- |
| `authRepository` | `src/services/authService.js` | `src/services/rest/restAuthRepository.js` |
| `lms` | `src/services/lmsService.js` | `src/services/rest/restLmsRepository.js` |
| `chat` | `src/services/chatService.js` | `src/services/rest/restChatRepository.js` |

Switching is configuration only. Create `.env.local` (see `.env.example`):

```
VITE_DATA_BACKEND=rest
VITE_API_BASE_URL=https://api.okatanass.com/v1
```

then `npm run build` and upload the `dist/` folder to `public_html` on Hostinger. Add this `.htaccess` to
`public_html` so deep links such as `/portal/teacher` load the app:

```
RewriteEngine On
RewriteCond %{REQUEST_FILENAME} !-f
RewriteCond %{REQUEST_FILENAME} !-d
RewriteRule . /index.html [L]
```

## API contract the Node.js server must provide

Conventions
- JSON bodies; timestamps as epoch milliseconds; list endpoints return an array or `{ items: [...] }`.
- Auth: `Authorization: Bearer <token>` from `POST /auth/login`. 401 signs the user out.
- Every write that includes `actor` must append an audit entry (same shape as Firestore `auditLogs`).
- Real time: `GET /events?token=...` is a Server-Sent Events stream emitting `event: invalidate` with
  `data: {"path":"/learners/abc/test-series-log"}` after each change. Without it the client polls every 8 s.
- The server must enforce the same permissions as `firestore.rules` (roles, guardian links, verified parents,
  append-only audit log).

Auth & users: `POST /auth/login`, `POST /auth/logout`, `GET /auth/session`, `POST /auth/password-reset`,
`POST /auth/verify-email`, `GET|POST /auth/bootstrap`, `GET|POST /users`, `PATCH /users/:uid`,
`PUT /users/:uid/role`, `PATCH /me`, `POST /learners/:id/guardians`, `DELETE /learners/:id/guardians/:parentUid`.

LMS:
- `GET /classes`, `PUT /classes/:id`, `DELETE /classes/:id`
- `GET|PUT /timetables/:classId`
- `POST /timetable-imports` (multipart: `file` = the PDF, JSON fields `classTimetables`, `teacherTimetables`, `legend`, `dayOrder`, `actor`), `GET /teacher-timetables/:key`, `GET|PUT /config/school-cycle` (`{dayOrder, anchorDate, anchorDay}`), `GET /config/timetable-codes`, `GET /timetable-imports?limit=`, `GET /timetable-imports/:id`, `GET /timetable-imports/:id/file` (returns the original PDF)
- `GET /learners?classId=|guardianUid=|subjectId=` (`subjectId` returns learners whose `subjectIds` contain it), `PUT /learners/:id/subjects` (`{subjects}`; the server derives `subjectIds` from the learner's grade), `POST /subject-groups/:subjectId/members` (`{grade, subject, add, remove, classesOn, classesOff}`; whole-class subjects are kept on the class and given to learners who join it), `GET /learners/:id/activities` (class activities plus subject group activities for the learner), `GET|PATCH /learners/:id`, `GET /learners/:id/test-series-log`, `GET /learners/:id/attendance`
- `GET /activities?teacherId=|classId=|limit=`, `POST /activities`, `GET|PATCH|DELETE /activities/:id`
- `GET|POST /activities/:id/grades` — **POST must write grade, test series log entry, submission status and audit
  entry in one database transaction**; `POST /activities/:id/grades/bulk`; `GET /activities/:id/grades/:learnerId`
- `GET /activities/:id/submissions`, `GET|PUT /activities/:id/submissions/:learnerId`, `GET /submissions?teacherId=&status=`
- `GET|PUT /classes/:id/attendance/:date`
- `GET /notices?audience=|classId=|limit=`, `POST /notices`, `DELETE /notices/:id`
- `GET|POST /live-updates`, `DELETE /live-updates/:id`
- `GET /staff-profiles`, `GET|PUT /staff-profiles/:uid`
- `GET|POST /lrc`, `PUT|DELETE /lrc/:id`; `GET|POST /hero-slides`, `PUT|DELETE /hero-slides/:id`; `GET|POST /gallery`, `DELETE /gallery/:id`
- `GET|POST /knowledge-base`, `PUT|DELETE /knowledge-base/:id`
- `GET|POST /audit-logs` (no update or delete endpoints)
- Photos arrive as compressed JPEG data URLs inside the JSON bodies (fields `photoURL`, `imageUrl`, `url`, `mediaUrl`, `photos`); allow request bodies of at least 2 MB.

Chat & presence: `PUT /chats/:threadId`, `GET /users/:uid/threads`, `GET|POST /chats/:threadId/messages`,
`GET /chats/:threadId/reads`, `PUT /chats/:threadId/reads/:uid`, `GET /chats/:threadId/typing`,
`PUT /chats/:threadId/typing/:uid`, `GET|PUT /presence/users/:uid`, `PUT|DELETE /presence/public/:sessionId`,
`GET /presence/public/count`.

## Data export
Export Auth users with `firebase auth:export users.json` (free). Firestore data can be read out with a small
firebase-admin script (same setup as `scripts/importLearners.mjs`) that writes each collection to JSON. Collection names map one-to-one to tables: `users`, `learners` (+ `testSeriesLog`,
`attendance`), `classes`, `timetables` (+ `timetableImports` with `chunks`), `activities` (+ `grades`, `submissions`), `notices`, `auditLogs`,
`staffProfiles`, `lrc`, `heroSlides`, `gallery`, `liveUpdates`, `knowledgeBase`.
