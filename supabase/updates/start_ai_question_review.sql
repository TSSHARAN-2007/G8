-- Run after deploying g8-ai-review and check-answer and applying ai_question_review.sql.
-- The worker stops after completion or 240 dispatches. Each question is tried at most 3 times.
select cron.schedule('g8-ai-backfill','* * * * *','select private.g8_ai_dispatch()');
