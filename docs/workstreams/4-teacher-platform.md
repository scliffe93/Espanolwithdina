# 4. Teacher platform and student accounts

The running of the teaching business inside the app.

## Built
- Roles: student, teacher, admin. Secure accounts with sync across devices and recovery codes.
- Teacher: today view, calendar and bookings, students and profiles, level access per student, move-up suggestions.
- Money: invoices for taught lessons, PDF and email, lesson packages with a balance, per-student pricing, students can say an invoice is paid.
- Student: home, calendar export, feedback (including lesson summaries and whiteboards), journey.
- Admin: accounts, roles, password resets, activity.
- Phone notifications, daily reminders, lesson briefs sent to the teacher beforehand.
- Homework preview (after sending, and from the lists); colours and emojis in marking; Dina's requests for words and pictures (`node scripts/content-requests.mjs`).
- Messages between Dina and each student, an Updates list with a red dot, and lesson changes students accept or decline.
- A bell in the corner with a *What's new* panel: lesson changes shown as Was and Now with Accept, I can't make it and Write to Dina, plus a banner on every page until the student answers.
- Teacher hours (weekly times, blocked dates) and lesson requests from students, accepted by booking or declined with a note.

## Where
`src/screens/teach/`, `src/screens/student/`, `src/lib/platform/` (types, backend, cloudBackend), `supabase/functions/_shared/account-core.ts`.

## Check
`npx vitest run`, and the platform demo script. See `docs/PLATFORM.md` and `docs/ACCOUNTS.md`.

## Open
- Messages and updates, and Dina's word requests (14 Dec 2026), are in the app but not on the server yet: they need the migration `20261214000000_lwd_messages.sql` and a function deploy.
- Deployed on 9 Dec 2026 (function v35): the booking calendar with half-hour start times and lesson lengths (30, 45, 60, 90 min), online or face to face, and students asking to move a lesson. Not yet watched on the live site: a student's first real request. The server before it (v34) had dropped the lengths and start steps whenever Dina saved her hours, so she should check Calendar → Your hours once and save.
