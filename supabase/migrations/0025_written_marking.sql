-- 0025: written answers marked part by part, and tests done on paper.
--
--  * Learners answer each part, (a), (b)(i) ..., in its own box. Their answers stay
--    in attempts.answers: {question_id: {"(a)": "...", "(b)(i)": "..."}}.
--  * Teachers mark each part and can leave a note on it: attempts.marking =
--    {question_id: {"parts": {"(a)": 2}, "notes": {"(a)": "..."}}}. Learners see it only
--    once the test is marked and its full report is released. item_scores keeps the
--    total of each question, so reports and totals work as before.
--  * assignments.answer_mode: online | paper | either. For the last two the learner can
--    press "I handed it in on paper". The teacher then enters one total mark.
--
-- Safe to run more than once.

-- ---------- Columns ------------------------------------------------------
alter table public.assignments add column if not exists answer_mode text not null default 'online';
alter table public.assignments drop constraint if exists assignments_answer_mode_check;
alter table public.assignments add constraint assignments_answer_mode_check check (answer_mode in ('online', 'paper', 'either'));
alter table public.attempts add column if not exists marking jsonb not null default '{}';
alter table public.attempts add column if not exists on_paper boolean not null default false;

-- ---------- What the learner may see --------------------------------------
-- Same as 0009, plus the rule for work handed in on paper.
create or replace function public.attempt_release(p_attempt uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  at public.attempts%rowtype;
  t public.tests%rowtype;
  a public.assignments%rowtype;
  v_used int;
  v_report boolean;
  v_solutions boolean;
begin
  select * into at from public.attempts where id = p_attempt;
  if not found or not public.can_view_student(at.student_id) then return null; end if;
  select * into t from public.tests where id = at.test_id;
  select * into a from public.assignments where id = at.assignment_id;

  if public.is_staff() then
    v_report := true; v_solutions := true;
  else
    v_report := public.release_reached(t.report_release, at.status, a.due_at, a.results_released_at);
    v_solutions := public.release_reached(t.reveal_answers, at.status, a.due_at, a.results_released_at);
    -- "Straight after submitting" must not hand out answers while the student
    -- can still take the test again: wait for the last attempt or the deadline.
    if v_solutions and t.reveal_answers = 'after_submit' then
      select count(*) into v_used from public.attempts where assignment_id = at.assignment_id and student_id = at.student_id;
      v_solutions := v_used >= a.max_attempts or (a.due_at is not null and a.due_at < now());
    end if;
    -- Solutions show right and wrong, so they include the full report.
    if v_solutions then v_report := true; end if;
    -- Handed in on paper: nothing is shown until the teacher has entered the mark,
    -- so nobody can press the button just to see the answers.
    if at.on_paper and at.status <> 'marked' then v_report := false; v_solutions := false; end if;
  end if;

  return jsonb_build_object(
    'report', v_report,
    'detail', case when at.on_paper then 'score_only' when v_solutions or public.is_staff() then 'full' else t.report_detail end,
    'solutions', v_solutions,
    'report_rule', t.report_release,
    'detail_rule', t.report_detail,
    'solutions_rule', t.reveal_answers,
    'due_at', a.due_at,
    'released_at', a.results_released_at,
    'max_attempts', a.max_attempts);
end $$;

-- Same as 0015, plus the marking of each part, on_paper and answer_mode.
create or replace function public.get_attempt_paper(p_attempt uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  at public.attempts%rowtype;
  v_rel jsonb;
  v_report boolean;
  v_full boolean;
  v_sol boolean;
  v_deadline timestamptz;
  v_result jsonb;
begin
  select * into at from public.attempts where id = p_attempt;
  if not found or not public.can_view_student(at.student_id) then
    raise exception 'Attempt not found';
  end if;
  v_rel := public.attempt_release(p_attempt);
  v_report := (v_rel ->> 'report')::boolean;
  v_full := v_report and v_rel ->> 'detail' = 'full';
  v_sol := (v_rel ->> 'solutions')::boolean;

  select case when t.time_limit_minutes is null then a.due_at
              else least(coalesce(a.due_at, 'infinity'::timestamptz), at.started_at + make_interval(mins => t.time_limit_minutes)) end
    into v_deadline
    from public.tests t join public.assignments a on a.id = at.assignment_id where t.id = at.test_id;

  select jsonb_build_object(
    'attempt', jsonb_build_object('id', at.id, 'assignment_id', at.assignment_id, 'status', at.status, 'started_at', at.started_at,
                                  'submitted_at', at.submitted_at, 'answers', at.answers,
                                  'item_scores', case when v_full then at.item_scores else '{}'::jsonb end,
                                  'marking', case when v_full and (at.status = 'marked' or public.is_staff()) then at.marking else '{}'::jsonb end,
                                  'on_paper', at.on_paper,
                                  'score', case when v_report then at.score end,
                                  'max_score', at.max_score, 'attempt_no', at.attempt_no,
                                  'marked_at', at.marked_at, 'deadline', v_deadline),
    'test', jsonb_build_object('id', t.id, 'title', t.title, 'description', t.description,
                               'time_limit_minutes', t.time_limit_minutes, 'level', t.level,
                               'shuffle_choices', t.shuffle_choices,
                               'answer_mode', (select a.answer_mode from public.assignments a where a.id = at.assignment_id)),
    'student', (select jsonb_build_object('id', p.id, 'full_name', p.full_name, 'student_code', p.student_code)
                  from public.profiles p where p.id = at.student_id),
    'class', (select b.name from public.assignments a join public.batches b on b.id = a.batch_id where a.id = at.assignment_id),
    'release', v_rel,
    'revealed', v_sol,
    'questions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', q.id, 'type', q.type, 'stem', q.stem, 'options', q.options,
               'images', q.images, 'marks', coalesce(tq.marks, q.marks),
               'chapter_code', q.chapter_code, 'chapter_name', c.name, 'topic', q.topic,
               'shuffle_choices', q.shuffle_choices,
               'answer', case when v_sol then q.answer end,
               'mark_scheme', case when v_sol then q.mark_scheme end,
               'explanation', case when v_sol then q.explanation end)
             order by case when t.shuffle_questions then md5(at.id::text || q.id::text) else lpad(tq.position::text, 8, '0') end)
        from public.test_questions tq
        join public.questions q on q.id = tq.question_id
        left join public.chapters c on c.code = q.chapter_code
       where tq.test_id = t.id), '[]'::jsonb))
  into v_result
  from public.tests t where t.id = at.test_id;
  return v_result;
end $$;

-- Same as 0009, plus on_paper.
drop function if exists public.my_attempts();
create function public.my_attempts()
returns table (id uuid, assignment_id uuid, test_id uuid, test_title text, attempt_no int,
               status public.attempt_status, started_at timestamptz, submitted_at timestamptz,
               score numeric, max_score numeric, report_ready boolean, solutions_ready boolean, on_paper boolean)
language sql stable security definer set search_path = '' as $$
  select at.id, at.assignment_id, at.test_id, t.title, at.attempt_no, at.status, at.started_at, at.submitted_at,
         case when (r ->> 'report')::boolean then at.score end, at.max_score,
         (r ->> 'report')::boolean, (r ->> 'solutions')::boolean, at.on_paper
    from public.attempts at
    join public.tests t on t.id = at.test_id
    cross join lateral (select public.attempt_release(at.id) as r) rel
   where at.student_id = auth.uid()
   order by at.started_at desc
$$;

-- Same as 0012, plus: a paper handed in stays locked in Practice until it is marked.
create or replace function public.question_locked_for_me(p_question uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and not public.is_staff() and exists (
    select 1
      from public.test_questions tq
      join public.attempts at on at.test_id = tq.test_id and at.student_id = auth.uid()
      join public.assignments a on a.id = at.assignment_id
     where tq.question_id = p_question
       and (at.status = 'in_progress'
            or (at.on_paper and at.status = 'submitted')
            or ((a.due_at is null or a.due_at > now())
                and (select count(*) from public.attempts x
                      where x.assignment_id = a.id and x.student_id = auth.uid()) < a.max_attempts)))
$$;

-- ---------- Learner: start online, or hand in on paper ----------------------
-- start_attempt (0012) keeps all its checks; a paper-only test cannot be started online.
do $$ begin
  if not exists (select 1 from pg_proc where proname = 'start_attempt_0012') then
    alter function public.start_attempt(uuid) rename to start_attempt_0012;
  end if;
end $$;
revoke execute on function public.start_attempt_0012(uuid) from public, anon, authenticated;
create or replace function public.start_attempt(p_assignment uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  if public.assigned_to_me(p_assignment) and (select a.answer_mode from public.assignments a where a.id = p_assignment) = 'paper' then
    raise exception 'This test is done on paper. Hand it to your teacher, then press "I handed it in on paper".';
  end if;
  return public.start_attempt_0012(p_assignment);
end $$;

create or replace function public.submit_on_paper(p_assignment uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not public.assigned_to_me(p_assignment) then raise exception 'This test is not assigned to you'; end if;
  if (select a.answer_mode from public.assignments a where a.id = p_assignment) = 'online' then
    raise exception 'Your teacher wants this test answered online.';
  end if;
  v_id := public.start_attempt_0012(p_assignment);   -- deadline, attempts allowed and account checks
  update public.attempts set on_paper = true, status = 'submitted', submitted_at = now()
   where id = v_id and student_id = auth.uid();
  return v_id;
end $$;

-- ---------- Teacher: marks for work done on paper ----------------------------
-- p_marks = {student_id: mark}. Works whether or not the learner pressed the button,
-- also after the deadline. Online work that was already submitted is never changed.
create or replace function public.record_paper_marks(p_assignment uuid, p_marks jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare
  a public.assignments%rowtype;
  at public.attempts%rowtype;
  v_max numeric; v_n int := 0; r record; v_student uuid; v_mark numeric; v_name text;
begin
  if not public.is_staff() then raise exception 'Only teachers can enter marks'; end if;
  select * into a from public.assignments where id = p_assignment;
  if not found then raise exception 'Assignment not found'; end if;
  if jsonb_typeof(p_marks) is distinct from 'object' or pg_column_size(p_marks) > 100000 then raise exception 'Bad list of marks'; end if;
  select coalesce(sum(coalesce(tq.marks, q.marks)), 0) into v_max
    from public.test_questions tq join public.questions q on q.id = tq.question_id where tq.test_id = a.test_id;

  for r in select key, value from jsonb_each_text(p_marks) loop
    v_student := r.key::uuid;
    if not public.can_manage_student(v_student) or not (coalesce(a.student_id = v_student, false)
         or exists (select 1 from public.batch_students s where s.batch_id = a.batch_id and s.student_id = v_student)
         or exists (select 1 from public.attempts x where x.assignment_id = a.id and x.student_id = v_student)) then
      raise exception 'This learner is not in this assignment';
    end if;
    select full_name into v_name from public.profiles where id = v_student;
    if r.value is null or r.value !~ '^[0-9]+(\.[0-9]+)?$' then raise exception 'Enter a number for %', v_name; end if;
    v_mark := r.value::numeric;

    select * into at from public.attempts x where x.assignment_id = a.id and x.student_id = v_student
     order by x.on_paper desc, (x.status = 'in_progress') desc, x.attempt_no desc limit 1 for update;
    if at.id is not null and not at.on_paper and at.status <> 'in_progress' then raise exception '% already submitted this test online', v_name; end if;
    if v_mark > coalesce(at.max_score, v_max) then raise exception 'The mark for % is more than the paper''s total', v_name; end if;
    if at.id is null then
      insert into public.attempts (assignment_id, test_id, student_id, attempt_no, max_score)
      values (a.id, a.test_id, v_student, 1, v_max) returning * into at;
    end if;
    if at.status = 'in_progress' then
      update public.attempts set on_paper = true, status = 'submitted', submitted_at = now() where id = at.id;
    end if;
    update public.attempts set score = v_mark, status = 'marked' where id = at.id;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

-- ---------- Privileges ---------------------------------------------------
revoke execute on function public.my_attempts(), public.start_attempt(uuid), public.submit_on_paper(uuid),
  public.record_paper_marks(uuid, jsonb) from public, anon;
grant execute on function public.my_attempts(), public.start_attempt(uuid), public.submit_on_paper(uuid),
  public.record_paper_marks(uuid, jsonb) to authenticated;

notify pgrst, 'reload schema';
