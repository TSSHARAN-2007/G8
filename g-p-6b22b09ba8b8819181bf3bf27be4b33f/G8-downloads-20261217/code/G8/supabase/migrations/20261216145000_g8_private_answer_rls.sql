alter table private.question_answers enable row level security;
create policy "service role may read private answer keys"
  on private.question_answers for select to service_role using (true);
