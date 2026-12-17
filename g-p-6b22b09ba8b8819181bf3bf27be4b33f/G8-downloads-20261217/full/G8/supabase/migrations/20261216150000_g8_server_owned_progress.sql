drop policy if exists "users insert their own progress" on public.user_progress;
drop policy if exists "users update their own progress" on public.user_progress;
revoke insert, update on public.user_progress from authenticated;
