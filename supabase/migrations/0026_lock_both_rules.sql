-- 0026: question_locked_for_me with the rules of both 0025 files together.
-- Each of them replaced this function, so the last one run undid the other:
--   * repeats_in_every_paper: a question in a running test is locked in every paper;
--   * written_marking: a paper handed in stays locked until it is marked.
-- Run once after both 0025 files. Safe to run again.

create or replace function public.question_locked_for_me(p_question uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and not public.is_staff() and exists (
    select 1
      from public.test_questions tq
      join public.attempts at on at.test_id = tq.test_id and at.student_id = auth.uid()
      join public.assignments a on a.id = at.assignment_id
     where tq.question_id in (select r.id from public.questions r
                              where r.dup_key = (select me.dup_key from public.questions me where me.id = p_question))
       and (at.status = 'in_progress'
            or (at.on_paper and at.status = 'submitted')
            or ((a.due_at is null or a.due_at > now())
                and (select count(*) from public.attempts x
                      where x.assignment_id = a.id and x.student_id = auth.uid()) < a.max_attempts)))
$$;

notify pgrst, 'reload schema';
