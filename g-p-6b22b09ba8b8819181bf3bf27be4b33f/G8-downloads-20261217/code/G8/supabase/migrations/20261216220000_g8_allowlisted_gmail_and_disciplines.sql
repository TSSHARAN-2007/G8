create table if not exists public.approved_emails (
  email text primary key,
  display_name text not null,
  welcome_note text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.approved_emails enable row level security;
drop policy if exists "approved users can see their own phone approval" on public.approved_phones;
drop policy if exists "approved users can read published questions" on public.questions;
drop policy if exists "users read their own progress" on public.user_progress;
drop policy if exists "users insert their own progress" on public.user_progress;
drop policy if exists "users update their own progress" on public.user_progress;
drop policy if exists "users delete their own progress" on public.user_progress;
create policy "users can read own email approval" on public.approved_emails for select to authenticated
  using (lower(email)=lower((select auth.jwt()->>'email')) and is_active);
grant select on public.approved_emails to authenticated;
alter table public.questions add column if not exists discipline text not null default 'CS' check (discipline in ('CS','ME'));
create index if not exists questions_discipline_filter_idx on public.questions (discipline,status,subject,topic,year);
create policy "approved emails can read published questions" on public.questions for select to authenticated
  using(status='published' and exists(select 1 from public.approved_emails e where lower(e.email)=lower((select auth.jwt()->>'email')) and e.is_active));
create policy "approved emails read own progress" on public.user_progress for select to authenticated
  using(user_id=(select auth.uid()) and exists(select 1 from public.approved_emails e where lower(e.email)=lower((select auth.jwt()->>'email')) and e.is_active));
create policy "approved emails delete own progress" on public.user_progress for delete to authenticated
  using(user_id=(select auth.uid()) and exists(select 1 from public.approved_emails e where lower(e.email)=lower((select auth.jwt()->>'email')) and e.is_active));
insert into public.approved_emails(email,display_name,welcome_note) values
  ('viswaksj2008@gmail.com','VISWA BHAI-GULAB JAMUN','WELCOME VISWA BHAI-GULAB JAMUN'),
  ('tssharanofficial@gmail.com','MAX','WELCOME MAX'),
  ('simhakamal25@gmail.com','KAMAL BHAI','WELCOME KAMAL BHAI')
on conflict(email) do update set display_name=excluded.display_name,welcome_note=excluded.welcome_note,is_active=true;
