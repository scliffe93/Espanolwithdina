-- Learning with Dina — the AI reader's own tables.
-- The switch and the count of reads are about what is spent, so they are kept apart from lwd_platform, where the
-- general record routes could reach them: nothing but the `account` Edge Function's AI routes reads or writes here.
--   lwd_ai_state: one row, the administrator's off/on switch.
--   lwd_ai_reads: one row per read sent to the model; this month's rows are the count against the monthly limit.
-- Neither points at lwd_users, so removing an account never changes the switch or the count.
-- Row Level Security is on with no policies, as on every other table.

create table if not exists public.lwd_ai_state (
  id int primary key check (id = 1),
  is_on boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

create table if not exists public.lwd_ai_reads (
  id bigint generated always as identity primary key,
  user_id uuid,
  at timestamptz not null default now()
);
create index if not exists lwd_ai_reads_at_idx on public.lwd_ai_reads(at);

alter table public.lwd_ai_state enable row level security;
alter table public.lwd_ai_reads enable row level security;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on public.lwd_ai_state from anon;
    revoke all on public.lwd_ai_reads from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on public.lwd_ai_state from authenticated;
    revoke all on public.lwd_ai_reads from authenticated;
  end if;
end $$;

-- An earlier build kept the switch in a platform row; it was never used on the live site.
delete from public.lwd_platform where id = 'ai-state';
