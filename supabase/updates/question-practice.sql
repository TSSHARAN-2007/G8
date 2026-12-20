-- Run once in the G8 SQL editor before deploying the updated function and site.
-- Existing question and progress rows remain compatible.
alter table public.questions
  add column if not exists title text,
  add column if not exists difficulty text;
alter table public.questions drop constraint if exists questions_question_type_check;
alter table public.questions add constraint questions_question_type_check
  check (question_type in ('MCQ', 'MSQ', 'NAT', 'TEXT'));

-- Only the trusted Edge Function may write evaluated progress.
create or replace function public.g8_record_attempt(
  p_user uuid, p_question text, p_answer jsonb, p_correct boolean
)
returns public.user_progress
language plpgsql security invoker set search_path = ''
as $$
declare result public.user_progress;
begin
  insert into public.user_progress as existing
    (user_id, question_id, selected_answer, is_correct, attempts, updated_at)
  values (p_user, p_question, p_answer, p_correct, 1, now())
  on conflict (user_id, question_id) do update set
    selected_answer = excluded.selected_answer,
    is_correct = excluded.is_correct,
    attempts = existing.attempts + 1,
    updated_at = now()
  where existing.selected_answer->>'request_id'
    is distinct from excluded.selected_answer->>'request_id'
  returning * into result;
  if not found then
    select * into result from public.user_progress
    where user_id = p_user and question_id = p_question;
  end if;
  return result;
end;
$$;
revoke all on function public.g8_record_attempt(uuid,text,jsonb,boolean) from public, anon, authenticated;
grant execute on function public.g8_record_attempt(uuid,text,jsonb,boolean) to service_role;

-- Independently checked example. Never overwrite an existing answer key.
insert into private.question_answers(question_id,answer,display_answer,explanation)
select id,'1'::jsonb,'B. antagonist','A protagonist is the main character. An antagonist opposes the protagonist, so antagonist is the opposite here.'
from public.questions where id='cs-2026-1-p01-01'
  and question ilike '%antonym of the word protagonist%' and options->>1='antagonist'
on conflict (question_id) do nothing;
