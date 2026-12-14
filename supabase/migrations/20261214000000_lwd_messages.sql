-- Messages between the teacher and a student, and the "Updates" list (what has changed, with a red dot until seen).
-- Both live in lwd_platform like everything else: a message row belongs to the student's conversation (student_id),
-- a notice row to the person it is for (student_id holds that person, teacher or student).
-- 'contentreq': the teacher's requests for words and pictures in the app's own content (student_id holds the teacher).
alter table public.lwd_platform drop constraint if exists lwd_platform_kind_check;
alter table public.lwd_platform add constraint lwd_platform_kind_check check (kind in ('booking', 'homework', 'feedback', 'activity', 'invoice', 'config', 'credit', 'student', 'lesson', 'lessonwork', 'resource', 'request', 'message', 'notice', 'contentreq'));
