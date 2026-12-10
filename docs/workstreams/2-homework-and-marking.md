# 2. Homework and marking

Setting homework, the student doing it, and the teacher going through it answer by answer.

## Built
- Homework from the app's own exercises, from the teacher's material (PDF, Word, pasted text), or from a lesson's tasks.
- Marking sheet: Right and Wrong buttons on every answer, notes, corrections, and a chip when a wrong answer looks like a slight spelling slip.
- The sheet expands to the whole window and each row opens to full detail.
- Every homework type explains itself when reviewed: what was asked, the original sentence for fix-the-mistake, build-a-sentence and fill-the-gap, and what was paired in matching.
- Assign homework opens on two choices: the teacher's own homework (her PDFs, photos, Word and other files) or an activity from the list.
- Own homework: files marked as learning (an explanation) or questions (the work). The student reads them in the page (PDF, photos, Word and text are drawn; PowerPoint, Excel and old .doc are download only), types answers and hands in; it is marked like written homework. Learning with no questions has no deadline.
- Every file has a Download button. The teacher can also upload straight into a bank from the student page.
- Learning bank: every explanation shared with a student stays at `student/learning`, and on the teacher's student page under Homework, until the teacher removes it.
- Files live in a private Supabase Storage bucket (`lwd-files`); the Edge Function signs short-lived links. In the demo they stay on the device.
- Sheets are sized to the visible window and stop short of the bottom edge.
- Homework lists run by when it was handed in, latest first, and each item is named after the student's lesson nearest to that date ("Homework for lesson 5"); until handed in, the lesson nearest to when it was set (`lessonFor` in `src/lib/platform/homework.ts`).
- AI reader on the teacher's own homework (`src/screens/teach/AiWorksheet.tsx`, `supabase/functions/_shared/worksheet.ts`, routes `platform/ai*` in `account-core.ts`). When she uploads questions it reads the files (Claude Opus 5.5, one streamed call per read, through the official SDK in `supabase/functions/account/index.ts`) and returns a draft: what it found, things to check, and the questions as gap, choice or open exercises with answers. She edits the draft, sees it as the student will (phone or iPad width), and assigns; it is stored as `material` homework with her files attached and marked by the app. File names and the student's level are not sent to the model.
- The teacher uses the AI reader for any student and has nothing to manage. The switch is the administrator's, on the Admin page (`AiCard` in `src/screens/Admin.tsx`; route `platform/ai/switch` is admin-only).
- Spending is held on the server: the switch (`lwd_ai_state`) and one row per read (`lwd_ai_reads`, this month's rows are the count) live in tables of their own (migration `20261210000000_lwd_ai.sql`) that no general record route can reach; the count is taken and checked in one statement; a read the provider turned away before doing any work is not counted. `AI_MONTHLY_LIMIT` (default 200; 0 is a real setting) is the monthly limit. Off unless the `ANTHROPIC_API_KEY` function secret is set.
- One read carries at most 6 files: PDFs up to 8 MB and 15 pages, photos up to 3.5 MB, 16 MB in all. Anything left out is named to the teacher with the reason. A photo over 3 MB or 6000 pixels is uploaded as a lighter copy (`src/lib/imageShrink.ts`). The call has no automatic retry (a retry is a second charge) and a 130 s limit, inside the function's own.
- The reading belongs to the form (`useAiReader`), not the panel, so it never starts a second time because the panel came back, and an answer that lands after the form is reopened is dropped. A choice can only be assigned when its answer is one of its options; she chooses whether the student is also given her original file.
- For the student: a missing accent in a typed gap counts as right but is pointed out and noted (`gapVerdict`); homework of open questions only has no score (the mark is the teacher's); the teacher's files stay within reach during the exercises; a failed hand-in can be tried again without re-answering.
- The demo shows a labelled sample draft and calls nothing. For local work with real accounts, `server/dev-server.ts` has an in-memory file store and, with `LWD_FAKE_AI=1`, a stand-in for the model.
- The activity list has a search box.
- Lesson debrief feeding an adaptive weekly plan; writing sent to the teacher; Sunday recap.

## Where
`src/screens/teach/HomeworkReview.tsx`, `src/screens/teach/HomeworkAssignForm.tsx`, `src/components/Files.tsx`, `src/screens/student/Learning.tsx`, `src/screens/student/`, `src/lib/exercises.ts`, `src/lib/material.ts`, `src/lib/platform/plan.ts`, `supabase/functions/_shared/adapt.ts`.

## Check
`npx vitest run tests/spelling-slip.test.ts tests/lesson-homework.test.ts tests/files-api.test.ts tests/ai-worksheet.test.ts`, then `scripts/marking-e2e.cjs`, `scripts/material-e2e.cjs` and `scripts/own-homework-e2e.cjs` (demo), and `scripts/ai-cloud-e2e.cjs` (real accounts on the local server; its header says how to start it).

## Open
- The AI reader has not made a real call yet: no key was available when it was built, so the model's answers have only been stood in for in tests. After the key is set, read one real worksheet and check the draft, the time it takes (the limit is 130 s; effort is set to `low` and `max_tokens` to 10000 to stay inside it, both to be tuned from real reads) and the cost in the Anthropic console.
- The independent review of the AI reader (10 Dec 2026) found the issues fixed above. Its second-opinion step did not run (a usage limit), so each finding was checked by hand against the code and covered by a test instead.
- The file backend was deployed on 25 Nov 2026 (function v29, bucket `lwd-files`). The new routes answer correctly for a student. A teacher's real upload has not been watched yet: the signed-link calls to Storage in `supabase/functions/account/index.ts` first run when Dina uploads a file.
- Fixed and deployed on 25 Nov 2026 (function v31): a student opening a file on the live site was told "That file is not available". The live database stores each row as a JSON string, so the check for "does this student's homework or learning bank point at this file" never matched (`fileRefs` in `account-core.ts`). The same fault would have removed a file still in use when another record pointing at it was deleted.
- Files left behind when an upload is abandoned, or when a student account is deleted, are not cleaned up.
- Dina's view on the Right/Wrong flow after using it on real homework.
