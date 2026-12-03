-- Lesson requests: a student asks for one of the teacher's free slots, and she accepts or declines.
-- They live in lwd_platform like every other record, under a new kind.
alter table public.lwd_platform drop constraint if exists lwd_platform_kind_check;
alter table public.lwd_platform add constraint lwd_platform_kind_check check (kind in ('booking', 'homework', 'feedback', 'activity', 'invoice', 'config', 'credit', 'student', 'lesson', 'lessonwork', 'resource', 'request'));
