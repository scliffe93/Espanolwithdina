-- Learning with Dina — the AI helper on a student's own pages.
-- lwd_ai_students: one row per student the administrator has turned it on for, with that student's monthly limit.
-- No row means it is off for them. lwd_ai_reads gains the kind of each use, so the teacher's reads of her own
-- homework ('worksheet') and each student's own uses are counted apart.
alter table public.lwd_ai_reads add column if not exists kind text not null default 'worksheet';
create index if not exists lwd_ai_reads_user_idx on public.lwd_ai_reads(user_id, at);

create table if not exists public.lwd_ai_students (
  student_id uuid primary key,
  monthly_limit int not null default 300 check (monthly_limit >= 0),
  updated_at timestamptz not null default now()
);
alter table public.lwd_ai_students enable row level security;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on public.lwd_ai_students from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on public.lwd_ai_students from authenticated;
  end if;
end $$;
