create schema if not exists private;

create table if not exists public.approved_phones (
  phone_e164 text primary key check (phone_e164 ~ '^\\+[1-9][0-9]{7,14}$'),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.questions (
  id text primary key,
  year smallint not null check (year between 2000 and 2100),
  session text,
  subject text not null,
  topic text not null,
  question_type text not null check (question_type in ('MCQ','MSQ','NAT')),
  question text not null,
  options jsonb not null default '[]'::jsonb check (jsonb_typeof(options) = 'array'),
  source_file text,
  source_page integer,
  status text not null default 'draft' check (status in ('draft','published')),
  created_at timestamptz not null default now()
);
create index if not exists questions_filters_idx on public.questions (status, subject, topic, year);

create table if not exists private.question_answers (
  question_id text primary key references public.questions(id) on delete cascade,
  answer jsonb not null,
  display_answer text,
  explanation text,
  numeric_tolerance numeric not null default 0 check (numeric_tolerance >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.user_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  question_id text not null references public.questions(id) on delete cascade,
  selected_answer jsonb not null,
  is_correct boolean not null,
  attempts integer not null default 1 check (attempts > 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, question_id)
);

alter table public.approved_phones enable row level security;
alter table public.questions enable row level security;
alter table public.user_progress enable row level security;

create policy "approved users can see their own phone approval"
  on public.approved_phones for select to authenticated
  using (phone_e164 = '+' || regexp_replace(coalesce((select auth.jwt() ->> 'phone'), ''), '[^0-9]', '', 'g') and is_active);

create policy "approved users can read published questions"
  on public.questions for select to authenticated
  using (
    status = 'published'
    and exists (
      select 1 from public.approved_phones ap
      where ap.phone_e164 = '+' || regexp_replace(coalesce((select auth.jwt() ->> 'phone'), ''), '[^0-9]', '', 'g')
        and ap.is_active
    )
  );

create policy "users read their own progress"
  on public.user_progress for select to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.approved_phones ap
      where ap.phone_e164 = '+' || regexp_replace(coalesce((select auth.jwt() ->> 'phone'), ''), '[^0-9]', '', 'g')
        and ap.is_active
    )
  );

create policy "users insert their own progress"
  on public.user_progress for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.approved_phones ap
      where ap.phone_e164 = '+' || regexp_replace(coalesce((select auth.jwt() ->> 'phone'), ''), '[^0-9]', '', 'g')
        and ap.is_active
    )
  );

create policy "users update their own progress"
  on public.user_progress for update to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.approved_phones ap
      where ap.phone_e164 = '+' || regexp_replace(coalesce((select auth.jwt() ->> 'phone'), ''), '[^0-9]', '', 'g')
        and ap.is_active
    )
  )
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.approved_phones ap
      where ap.phone_e164 = '+' || regexp_replace(coalesce((select auth.jwt() ->> 'phone'), ''), '[^0-9]', '', 'g')
        and ap.is_active
    )
  );

create policy "users delete their own progress"
  on public.user_progress for delete to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.approved_phones ap
      where ap.phone_e164 = '+' || regexp_replace(coalesce((select auth.jwt() ->> 'phone'), ''), '[^0-9]', '', 'g')
        and ap.is_active
    )
  );

grant select on public.approved_phones to authenticated;
grant select on public.questions to authenticated;
grant select, insert, update, delete on public.user_progress to authenticated;
revoke all on schema private from public, anon, authenticated;
revoke all on all tables in schema private from public, anon, authenticated;
