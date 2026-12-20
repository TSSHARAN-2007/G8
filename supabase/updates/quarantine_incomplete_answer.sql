-- Retain the source key for review while withholding an incomplete question from grading.
update private.question_answers
set explanation='[REVIEW] Source key found, but the question is missing its matrix. '||coalesce(explanation,'')
where question_id='cs-2021-1-p40-02' and answer='3'::jsonb
  and coalesce(explanation,'') not like '[REVIEW]%';
create or replace function public.g8_get_question_answer(q_id text)
returns table(answer jsonb,display_answer text,explanation text,numeric_tolerance numeric)
language sql stable set search_path='' as $$
  select qa.answer,qa.display_answer,qa.explanation,qa.numeric_tolerance
  from private.question_answers qa
  where qa.question_id=q_id and coalesce(qa.explanation,'') not like '[REVIEW]%';
$$;
update private.g8_ai_reviews set state='review',suggested_answer=null,explanation=null,updated_at=now()
where question_id='cs-2021-1-p40-02';
