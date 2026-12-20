-- Private, bounded Gemini review queue. Official keys remain separate.
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;
create table if not exists private.g8_ai_worker_secret (
  singleton boolean primary key default true check (singleton),
  token text not null,
  dispatches integer not null default 0
);
alter table private.g8_ai_worker_secret add column if not exists dispatches integer not null default 0;
alter table private.g8_ai_worker_secret enable row level security;
insert into private.g8_ai_worker_secret(singleton,token)
values (true,gen_random_uuid()::text || gen_random_uuid()::text)
on conflict do nothing;
create table if not exists private.g8_ai_reviews (
  question_id text primary key references public.questions(id),
  state text not null default 'pending' check (state in ('pending','running','checked','review','failed')),
  attempts integer not null default 0,
  lease_until timestamptz,
  suggested_answer text,
  explanation text,
  updated_at timestamptz not null default now()
);
alter table private.g8_ai_reviews enable row level security;
insert into private.g8_ai_reviews(question_id)
select q.id from public.questions q
where q.status='published' and q.question_type in ('MCQ','MSQ','NAT','TEXT')
  and not exists (select 1 from private.question_answers a where a.question_id=q.id)
on conflict do nothing;

create or replace function public.g8_ai_claim(p_token text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
  if not exists(select 1 from private.g8_ai_worker_secret where token=p_token) then
    raise exception 'Unauthorized';
  end if;
  update private.g8_ai_reviews set state='failed',updated_at=now()
  where state='running' and lease_until < now() and attempts>=3;
  update private.g8_ai_reviews r set state='review',updated_at=now()
  from public.questions q where q.id=r.question_id and r.state='pending' and (
    q.question_type='TEXT' or length(trim(q.question))<20 or
    (q.question_type in ('MCQ','MSQ') and coalesce(jsonb_array_length(q.options),0)<>4) or
    q.question ~* $re$\m(figure|diagram|shown|illustration|image|plot)\M$re$ or
    (q.question_type in ('MCQ','MSQ') and q.options::text ~ $re$[(][A-D][)]$re$)
  );
  with picked as (
    select r.question_id from private.g8_ai_reviews r join public.questions q on q.id=r.question_id
    where r.attempts<3 and (r.state='pending' or (r.state='running' and r.lease_until<now()))
    order by q.year desc,r.question_id for update of r skip locked limit 24
  ), claimed as (
    update private.g8_ai_reviews r set state='running',attempts=r.attempts+1,
      lease_until=now()+interval '5 minutes',updated_at=now()
    from picked p where r.question_id=p.question_id returning r.question_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('id',q.id,'question',q.question,
    'options',q.options,'type',q.question_type,'subject',q.subject)), '[]'::jsonb)
  into result from claimed c join public.questions q on q.id=c.question_id;
  return result;
end $$;
create or replace function public.g8_ai_finish(p_token text,p_results jsonb,p_retry boolean default false)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not exists(select 1 from private.g8_ai_worker_secret where token=p_token) then
    raise exception 'Unauthorized';
  end if;
  update private.g8_ai_reviews r set
    state=case when p_retry then case when r.attempts<3 then 'pending' else 'failed' end
      when x.answer is not null and x.explanation is not null then 'checked' else 'review' end,
    suggested_answer=case when p_retry then null else left(x.answer,1000) end,
    explanation=case when p_retry then null else left(x.explanation,2000) end,
    lease_until=null,updated_at=now()
  from jsonb_to_recordset(p_results) as x(id text,answer text,explanation text)
  where r.question_id=x.id and r.state='running';
end $$;
create or replace function public.g8_ai_cached(p_id text)
returns jsonb language sql security definer set search_path='' as $$
  select jsonb_build_object('answer',case
    when q.question_type='MCQ' and r.suggested_answer ~ '^[A-D]$'
      then r.suggested_answer||'. '||(q.options->>(ascii(r.suggested_answer)-65))
    else r.suggested_answer end,'explanation',r.explanation)
  from private.g8_ai_reviews r join public.questions q on q.id=r.question_id
  where r.question_id=p_id and r.state='checked';
$$;
revoke all on function public.g8_ai_claim(text), public.g8_ai_finish(text,jsonb,boolean),
  public.g8_ai_cached(text) from public,anon,authenticated;
grant execute on function public.g8_ai_claim(text), public.g8_ai_finish(text,jsonb,boolean),
  public.g8_ai_cached(text) to service_role;

-- Schedule only after the worker and answer checker are deployed.
create or replace function private.g8_ai_dispatch()
returns void language plpgsql security definer set search_path='' as $$
declare t text; i integer; n integer;
begin
  select token,dispatches into t,n from private.g8_ai_worker_secret where singleton for update;
  if n>=240 or not exists(select 1 from private.g8_ai_reviews where state in ('pending','running')) then
    if exists(select 1 from cron.job where jobname='g8-ai-backfill') then perform cron.unschedule('g8-ai-backfill'); end if;
    return;
  end if;
  update private.g8_ai_worker_secret set dispatches=dispatches+1 where singleton;
  for i in 1..3 loop
    perform net.http_post(
      url:='https://jomydrthwbfbqqsnogig.supabase.co/functions/v1/g8-ai-review',
      headers:=jsonb_build_object('Content-Type','application/json','x-g8-worker',t),
      body:='{}'::jsonb,timeout_milliseconds:=120000);
  end loop;
end $$;
revoke all on function private.g8_ai_dispatch() from public,anon,authenticated;
