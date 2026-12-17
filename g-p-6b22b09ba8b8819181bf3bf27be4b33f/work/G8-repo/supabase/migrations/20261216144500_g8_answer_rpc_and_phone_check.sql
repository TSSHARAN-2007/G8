alter table public.approved_phones
  drop constraint approved_phones_phone_e164_check;
alter table public.approved_phones
  add constraint approved_phones_phone_e164_format_check
  check (phone_e164 ~ '^[+][1-9][0-9]{7,14}$');

grant usage on schema private to service_role;
grant select on all tables in schema private to service_role;

create or replace function public.g8_get_question_answer(q_id text)
returns table(answer jsonb, display_answer text, explanation text, numeric_tolerance numeric)
language sql stable security invoker set search_path = ''
as $$
  select qa.answer, qa.display_answer, qa.explanation, qa.numeric_tolerance
  from private.question_answers qa
  where qa.question_id = q_id
$$;
revoke all on function public.g8_get_question_answer(text) from public, anon, authenticated;
grant execute on function public.g8_get_question_answer(text) to service_role;
