-- =====================================================================
-- 0030: practical skills, out-of-syllabus topics, Nikhil's Physics classes.
-- Run once in the Supabase SQL Editor AFTER 0029. Safe to run again.
--
-- 1. Practical questions (9702 Papers 3 and 5, 0625 Papers 5 and 6) get their
--    own kind. They were counted as "written".
-- 2. questions.off_syllabus = the topic that is no longer in the current
--    syllabus (empty = still in it). These questions stay in the bank and in
--    full papers, but practice, quizzes, games and worksheets leave them out
--    unless the person asks for them (p_old). The admin can mark or unmark any
--    question on the Questions page.
-- 3. Classes: Nikhil's Physics class (Sec 3 to Sec 6). Everyone else is simply
--    "General": no class needed. The old General classes are archived.
-- Nothing is deleted here.
-- =====================================================================

-- ---------- 1. Practical skills ---------------------------------------
insert into public.chapters (code, name, block, course, levels, sort_order) values
  ('IP1', 'Practical skills (Papers 5 and 6)', 'Practical', 'IGCSE', '{igcse1,igcse2}'::public.course_level[], 90)
on conflict (code) do nothing;

update public.questions q set type = 'practical'
  from public.papers p
 where p.id = q.paper_id and q.type::text = 'structured' and p.code ~ '^(0625/[56]|9702/[35])';
update public.questions set type = 'practical' where type::text = 'structured' and chapter_code in ('IP1', 'AP1', 'AP2');

-- Which questions a choice of kind means. "written" = theory papers only.
create or replace function public.question_kind_ok(p_kind text, p_type text)
returns boolean language sql immutable as $$
  select case p_kind when 'mix' then true when 'written' then p_type not in ('mcq', 'practical') else p_type = p_kind end
$$;

-- ---------- 2. Out of the current syllabus -----------------------------
-- Cambridge took these out of IGCSE Physics 0625 from the 2023 exams (syllabus
-- 2023-2025, page 57 "Changes to this syllabus", compared with 2026-2028).
-- The A Level papers in the bank start in 2022, the first year of the present
-- A Level content, so none of them is marked.
create or replace function public.off_syllabus_topic(p_code text, p_year int, p_type text, p_stem text, p_options jsonb)
returns text language sql immutable set search_path = '' as $$
  select case
    when p_code !~ '^0625/' or coalesce(p_year, 9999) > 2022 then null
    when p_stem ~* '(logic (gate|circuit)|digital circuit|truth table|\m(not|and|or|nor|nand|xor) gate)' then 'Logic gates'
    when p_stem ~* '(thermocouple|liquid-in-glass|\mfixed points?\M|sensitiv\w+.{0,80}thermometer|thermometer.{0,80}(sensitiv|linear))' then 'Measuring temperature'
    when p_stem ~* '(barometer|manometer|mm ?Hg|(cm|mm) of mercury|instrument.{0,60}determine the atmospheric pressure)' then 'Barometers and manometers'
    when p_stem ~* 'latent heat' then 'Latent heat'
    when p_stem ~* 'thermal capacity' then 'Thermal capacity'
    when p_stem ~* 'micrometer' or (p_type = 'mcq' and p_options::text ~* 'micrometer') then 'Micrometer screw gauge'
    when p_stem ~* '(demagneti[sz]|(method|way)s?\M.{0,40}magneti[sz]|strok(ed|ing).{0,60}magnet|magnet.{0,60}strok(ed|ing)|hammer.{0,120}(magnet|steel)|(magnet|steel).{0,120}hammer)' then 'Making and removing magnets'
  end
$$;

do $$
begin
  -- Only the first time, so a question the admin has unmarked stays unmarked.
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'questions' and column_name = 'off_syllabus') then
    alter table public.questions add column off_syllabus text;
    update public.questions q set off_syllabus = public.off_syllabus_topic(p.code, p.year, q.type::text, q.stem, q.options)
      from public.papers p
     where p.id = q.paper_id and public.off_syllabus_topic(p.code, p.year, q.type::text, q.stem, q.options) is not null;
  end if;
end $$;

-- Questions imported later are marked in the same way.
create or replace function public.trg_question_off_syllabus()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.off_syllabus is null and new.paper_id is not null then
    select public.off_syllabus_topic(p.code, p.year, new.type::text, new.stem, new.options) into new.off_syllabus
      from public.papers p where p.id = new.paper_id;
  end if;
  return new;
end $$;
drop trigger if exists question_off_syllabus on public.questions;
create trigger question_off_syllabus before insert on public.questions
  for each row execute function public.trg_question_off_syllabus();

-- Admin: mark or unmark many questions at once (as in 0021, plus off_syllabus).
create or replace function public.bulk_update_questions(p_ids uuid[], p_changes jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_add text[];
  v_remove text[];
  v_n int;
begin
  if not public.is_admin() then raise exception 'Only the admin can change questions'; end if;
  if coalesce(cardinality(p_ids), 0) = 0 then return 0; end if;
  if cardinality(p_ids) > 5000 then raise exception 'Pick at most 5000 questions at a time'; end if;
  if jsonb_typeof(coalesce(p_changes, 'null'::jsonb)) <> 'object' or p_changes = '{}'::jsonb then
    raise exception 'Nothing to change';
  end if;
  if p_changes ? 'chapter_code' and p_changes ->> 'chapter_code' is not null
     and not exists (select 1 from public.chapters where code = p_changes ->> 'chapter_code') then
    raise exception 'Unknown chapter %', p_changes ->> 'chapter_code';
  end if;
  if p_changes ? 'difficulty' and p_changes ->> 'difficulty' is not null
     and (p_changes ->> 'difficulty') not in ('1', '2', '3') then
    raise exception 'Difficulty must be 1, 2 or 3';
  end if;

  select coalesce(array_agg(distinct trim(t)) filter (where trim(t) <> ''), '{}') into v_add
    from jsonb_array_elements_text(case when jsonb_typeof(p_changes -> 'add_tags') = 'array' then p_changes -> 'add_tags' else '[]' end) t;
  select coalesce(array_agg(distinct lower(trim(t))) filter (where trim(t) <> ''), '{}') into v_remove
    from jsonb_array_elements_text(case when jsonb_typeof(p_changes -> 'remove_tags') = 'array' then p_changes -> 'remove_tags' else '[]' end) t;
  if exists (select 1 from unnest(v_add) t where length(t) > 60) then raise exception 'Tags can be at most 60 characters'; end if;

  update public.questions q set
    is_active    = case when p_changes ? 'is_active' then coalesce((p_changes ->> 'is_active')::boolean, q.is_active) else q.is_active end,
    chapter_code = case when p_changes ? 'chapter_code' then p_changes ->> 'chapter_code' else q.chapter_code end,
    difficulty   = case when p_changes ? 'difficulty' then (p_changes ->> 'difficulty')::smallint else q.difficulty end,
    level        = case when p_changes ? 'level' then (p_changes ->> 'level')::public.course_level else q.level end,
    off_syllabus = case when p_changes ? 'off_syllabus' then nullif(left(trim(p_changes ->> 'off_syllabus'), 80), '') else q.off_syllabus end,
    tags         = case when cardinality(v_add) + cardinality(v_remove) = 0 then q.tags else (
                     select coalesce(array_agg(z.t order by z.ord), '{}')
                       from (select distinct on (lower(u.t)) u.t, u.ord
                               from unnest(q.tags || v_add) with ordinality u(t, ord)
                              where trim(u.t) <> '' and not (lower(trim(u.t)) = any (v_remove))
                              order by lower(u.t), u.ord) z) end
   where q.id = any (p_ids);
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- ---------- 3. Lists and counts ----------------------------------------
-- As in 0028 and 0015, plus the practical kind and p_old (default: leave
-- out-of-syllabus questions out). A paper opened as a whole is always complete.
drop function if exists public.practice_questions(text, text[], text[], text[], int[], int, text, text, text, int);
drop function if exists public.guest_questions(text, text[], text[], text[], int[], int, text, text, int, uuid[]);
drop function if exists public.worksheet_questions(text, text[], text[], text[], int[], int, text, text, int, uuid[]);
drop function if exists public.paper_questions(text, text[], text[], int[], int, text, text, text, int, uuid[], uuid[]);
drop function if exists public.pyq_questions(uuid, text, int);
drop function if exists public.start_topic_quiz(uuid, int);

create or replace function public.practice_questions(
  p_kind text default 'mcq', p_levels text[] default null, p_chapters text[] default null,
  p_papers text[] default null, p_years int[] default null, p_difficulty int default null,
  p_filter text default 'all', p_order text default 'paper', p_seed text default '', p_limit int default 200, p_old boolean default false)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_tests jsonb := '{}'::jsonb;
begin
  perform public.practice_guard();
  if p_kind not in ('mcq', 'written', 'practical') then raise exception 'Bad kind'; end if;
  if p_filter = 'test_wrong' then
    select coalesce(jsonb_object_agg(ti.dup_key, jsonb_build_object('got', ti.got, 'out_of', ti.out_of, 'test', ti.test_title)), '{}'::jsonb)
      into v_tests
      from public.my_test_items() ti
     where ti.got < ti.out_of and not ti.fixed;
  end if;
  return coalesce((
    select jsonb_agg(x.j order by x.rn)
    from (
      select public.pyq_public(q) || jsonb_build_object(
               'answer_layout', q.answer_layout,
               'chapter_name', c.name,
               'from_test', v_tests -> q.dup_key,
               'mine', case
                 when p_kind = 'mcq' and pm.question_id is not null then jsonb_build_object('choice', pm.choice, 'correct', pm.correct, 'tries', pm.tries)
                 when p_kind <> 'mcq' and pw.question_id is not null then jsonb_build_object('done', pw.done, 'mode', pw.mode, 'self_score', pw.self_score, 'total', pw.total)
               end) j,
             row_number() over (order by
               case when p_order = 'random' then md5(coalesce(p_seed, '') || q.id::text) end,
               p.year desc nulls last, p.code, q.question_number) rn
      from (select distinct on (q0.dup_key) q0.*
              from public.questions q0
              left join public.papers p0 on p0.id = q0.paper_id
              left join public.chapters c0 on c0.code = q0.chapter_code
             where q0.is_active
               and public.question_kind_ok(p_kind, q0.type::text) and (q0.type <> 'mcq' or q0.answer is not null)
               and (q0.off_syllabus is null or p_old or coalesce(cardinality(p_papers), 0) > 0 or p_filter = 'test_wrong')
               and public.practice_level_ok(q0.level::text, c0.levels::text[], p_levels)
               and (coalesce(cardinality(p_chapters), 0) = 0 or q0.chapter_code = any (p_chapters))
               and (coalesce(cardinality(p_papers), 0) = 0 or p0.code = any (p_papers))
               and (coalesce(cardinality(p_years), 0) = 0 or p0.year = any (p_years))
               and (p_difficulty is null or q0.difficulty = p_difficulty)
             order by q0.dup_key, p0.year desc nulls last, p0.code desc) q
      left join public.papers p on p.id = q.paper_id
      left join public.chapters c on c.code = q.chapter_code
      left join lateral (select a.* from public.practice_mcq a join public.questions qa on qa.id = a.question_id
                          where p_kind = 'mcq' and a.student_id = auth.uid() and qa.dup_key = q.dup_key
                          order by a.updated_at desc limit 1) pm on true
      left join lateral (select a.* from public.practice_written a join public.questions qa on qa.id = a.question_id
                          where p_kind <> 'mcq' and a.student_id = auth.uid() and qa.dup_key = q.dup_key and qa.type = q.type
                          order by a.done desc, a.updated_at desc limit 1) pw on true
        where (p_filter = 'all'
             or (p_filter = 'new' and coalesce(pm.question_id, pw.question_id) is null)
             or (p_filter = 'wrong' and (pm.correct = false or (pw.done and pw.self_score is not null and pw.self_score < pw.total)))
             or (p_filter = 'right' and (pm.correct or (pw.done and pw.self_score >= pw.total)))
             or (p_filter = 'test_wrong' and v_tests ? q.dup_key))
        and not public.question_locked_for_me(q.id)
    ) x
    where x.rn <= least(greatest(coalesce(p_limit, 200), 1), 500)
  ), '[]'::jsonb);
end $$;

create or replace function public.guest_questions(
  p_kind text default 'mcq', p_levels text[] default null, p_chapters text[] default null,
  p_papers text[] default null, p_years int[] default null, p_difficulty int default null,
  p_order text default 'random', p_seed text default '', p_limit int default 10, p_exclude uuid[] default null, p_old boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_max int := coalesce((select (value ->> 'per_call')::int from public.portal_settings where key = 'guest'), 20);
  v_lim int := least(greatest(coalesce(p_limit, 10), 1), v_max);
  v jsonb;
begin
  if p_kind not in ('mcq', 'written', 'practical') then raise exception 'Bad kind'; end if;
  if coalesce(cardinality(p_exclude), 0) > 600 or coalesce(cardinality(p_chapters), 0) > 60
     or coalesce(cardinality(p_papers), 0) > 100 or coalesce(cardinality(p_years), 0) > 30 then
    raise exception 'Too many choices';
  end if;
  perform public.guest_take('sets');
  select coalesce(jsonb_agg(x.j order by x.rn), '[]'::jsonb) into v
  from (
    select jsonb_build_object('id', q.id, 'type', q.type, 'stem', q.stem, 'options', q.options, 'images', q.images,
             'marks', q.marks, 'difficulty', q.difficulty, 'chapter_code', q.chapter_code, 'question_number', q.question_number,
             'shuffle_choices', q.shuffle_choices, 'answer_layout', q.answer_layout,
             'paper', p.code, 'year', p.year, 'chapter_name', c.name, 'off', q.off_syllabus) j,
           row_number() over (order by
             case when coalesce(p_order, 'random') <> 'paper' then md5(coalesce(p_seed, '') || q.id::text) end,
             p.year desc nulls last, p.code, q.question_number) rn
    from (select distinct on (q0.dup_key) q0.*
            from public.questions q0
            left join public.papers p0 on p0.id = q0.paper_id
            left join public.chapters c0 on c0.code = q0.chapter_code
           where q0.is_active
             and public.question_kind_ok(p_kind, q0.type::text) and (q0.type <> 'mcq' or q0.answer is not null)
             and (q0.off_syllabus is null or p_old or coalesce(cardinality(p_papers), 0) > 0)
             and public.practice_level_ok(q0.level::text, c0.levels::text[], p_levels)
             and (coalesce(cardinality(p_chapters), 0) = 0 or q0.chapter_code = any (p_chapters))
             and (coalesce(cardinality(p_papers), 0) = 0 or p0.code = any (p_papers))
             and (coalesce(cardinality(p_years), 0) = 0 or p0.year = any (p_years))
             and (p_difficulty is null or q0.difficulty = p_difficulty)
           order by q0.dup_key, p0.year desc nulls last, p0.code desc) q
    left join public.papers p on p.id = q.paper_id
    left join public.chapters c on c.code = q.chapter_code
      where (coalesce(cardinality(p_exclude), 0) = 0 or q.dup_key not in (select e.dup_key from public.questions e where e.id = any (p_exclude)))
      and not exists (select 1 from public.guest_locked_keys() k where k.dup_key = q.dup_key)
  ) x
  where x.rn <= v_lim;
  return v;
end $$;

create or replace function public.worksheet_questions(
  p_kind text default 'mcq', p_levels text[] default null, p_chapters text[] default null,
  p_papers text[] default null, p_years int[] default null, p_difficulty int default null,
  p_order text default 'random', p_seed text default '', p_limit int default 20, p_exclude uuid[] default null, p_old boolean default false)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'Only teachers can make worksheets with answers.'; end if;
  if p_kind not in ('mcq', 'written', 'practical', 'mix') then raise exception 'Bad kind'; end if;
  return coalesce((
    select jsonb_agg(x.j order by x.rn)
    from (
      select to_jsonb(q) - 'created_by' - 'dup_key' || jsonb_build_object('paper', p.code, 'year', p.year, 'chapter_name', c.name, 'off', q.off_syllabus) j,
             row_number() over (order by
               case when coalesce(p_order, 'random') <> 'paper' then md5(coalesce(p_seed, '') || q.id::text) end,
               p.year desc nulls last, p.code, q.question_number) rn
      from (select distinct on (q0.dup_key) q0.*
              from public.questions q0
              left join public.papers p0 on p0.id = q0.paper_id
              left join public.chapters c0 on c0.code = q0.chapter_code
             where q0.is_active
               and public.question_kind_ok(p_kind, q0.type::text)
               and (q0.off_syllabus is null or p_old or coalesce(cardinality(p_papers), 0) > 0)
               and public.practice_level_ok(q0.level::text, c0.levels::text[], p_levels)
               and (coalesce(cardinality(p_chapters), 0) = 0 or q0.chapter_code = any (p_chapters))
               and (coalesce(cardinality(p_papers), 0) = 0 or p0.code = any (p_papers))
               and (coalesce(cardinality(p_years), 0) = 0 or p0.year = any (p_years))
               and (p_difficulty is null or q0.difficulty = p_difficulty)
             order by q0.dup_key, p0.year desc nulls last, p0.code desc) q
      left join public.papers p on p.id = q.paper_id
      left join public.chapters c on c.code = q.chapter_code
        where (coalesce(cardinality(p_exclude), 0) = 0 or q.dup_key not in (select e.dup_key from public.questions e where e.id = any (p_exclude)))
    ) x
    where x.rn <= least(greatest(coalesce(p_limit, 20), 1), 100)
  ), '[]'::jsonb);
end $$;

create or replace function public.paper_questions(
  p_kind text default 'mix', p_levels text[] default null, p_chapters text[] default null, p_years int[] default null,
  p_difficulty int default null, p_search text default null, p_order text default 'random', p_seed text default '',
  p_limit int default 20, p_exclude uuid[] default null, p_ids uuid[] default null, p_old boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_staff boolean := public.is_staff();
  s jsonb := coalesce((select value from public.portal_settings where key = 'papers'), '{}'::jsonb);
  v_guest boolean := auth.uid() is null;
  v_answers boolean := v_staff or (not v_guest and coalesce((s ->> 'answers')::boolean, true));
  v_max int := case when v_staff then 100 when v_guest then 20 else 60 end;
  v_lim int := least(greatest(coalesce(p_limit, 20), 1), v_max);
  v_find text := nullif(trim(coalesce(p_search, '')), '');
  v_left int; v_n int; v jsonb;
begin
  if v_guest then perform public.guest_take('sets'); end if;
  if not v_guest and not v_staff and public.my_role() is null then raise exception 'This account is switched off.'; end if;
  if p_kind not in ('mcq', 'written', 'practical', 'mix') then raise exception 'Bad kind'; end if;
  if coalesce(cardinality(p_exclude), 0) > 1000 or coalesce(cardinality(p_chapters), 0) > 100
     or coalesce(cardinality(p_years), 0) > 50 or coalesce(cardinality(p_ids), 0) > 100 or length(coalesce(v_find, '')) > 80 then
    raise exception 'Too many choices';
  end if;
  if v_find is not null then
    v_find := '%' || replace(replace(replace(v_find, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;
  if not v_staff then
    if not coalesce((s ->> 'open')::boolean, true) then raise exception 'The question paper maker is switched off right now.'; end if;
  end if;
  if not v_staff and not v_guest then
    -- Lock today's row first, so two calls at once cannot both use the same allowance.
    insert into public.paper_usage (user_id, day, n) values (auth.uid(), current_date, 0) on conflict (user_id, day) do nothing;
    select coalesce((s ->> 'questions_day')::int, 500) - u.n into v_left
      from public.paper_usage u where u.user_id = auth.uid() and u.day = current_date for update;
    if v_left <= 0 then raise exception 'You have loaded a lot of questions today. Please come back tomorrow for more.'; end if;
    v_lim := least(v_lim, v_left);
  end if;

  select coalesce(jsonb_agg(x.j order by x.rn), '[]'::jsonb), count(*) into v, v_n
  from (
    select jsonb_build_object('id', q.id, 'type', q.type, 'stem', q.stem, 'options', q.options, 'images', q.images,
             'marks', q.marks, 'difficulty', q.difficulty, 'chapter_code', q.chapter_code, 'question_number', q.question_number,
             'shuffle_choices', q.shuffle_choices, 'answer_layout', q.answer_layout, 'paper', p.code, 'year', p.year, 'chapter_name', c.name, 'off', q.off_syllabus)
           || case when v_answers then jsonb_build_object('answer', q.answer, 'mark_scheme', q.mark_scheme, 'explanation', q.explanation)
                   else '{}'::jsonb end j,
           row_number() over (order by
             case when coalesce(p_order, 'random') <> 'paper' then md5(coalesce(p_seed, '') || q.id::text) end,
             p.year desc nulls last, p.code, q.question_number) rn
    from (select distinct on (q0.dup_key, q0.type) q0.*
            from public.questions q0
            left join public.papers p0 on p0.id = q0.paper_id
            left join public.chapters c0 on c0.code = q0.chapter_code
           where q0.is_active
             and public.question_kind_ok(p_kind, q0.type::text)
             and (coalesce(cardinality(p_ids), 0) = 0 or q0.id = any (p_ids))
             and (q0.off_syllabus is null or p_old or coalesce(cardinality(p_ids), 0) > 0 or upper(p0.code) = upper(trim(p_search)))
             and public.practice_level_ok(q0.level::text, c0.levels::text[], p_levels)
             and (coalesce(cardinality(p_chapters), 0) = 0 or q0.chapter_code = any (p_chapters))
             and (coalesce(cardinality(p_years), 0) = 0 or p0.year = any (p_years))
             and (p_difficulty is null or q0.difficulty = p_difficulty)
             and (v_find is null or q0.stem ilike v_find or q0.topic ilike v_find or p0.code ilike v_find)
           order by q0.dup_key, q0.type, p0.year desc nulls last, p0.code desc) q
    left join public.papers p on p.id = q.paper_id
    left join public.chapters c on c.code = q.chapter_code
      where (coalesce(cardinality(p_exclude), 0) = 0 or q.dup_key not in (select e.dup_key from public.questions e where e.id = any (p_exclude)))
      and (v_staff or not exists (select 1 from public.guest_locked_keys() k where k.dup_key = q.dup_key))
  ) x
  where x.rn <= v_lim;

  if not v_staff and not v_guest and v_n > 0 then
    update public.paper_usage set n = n + v_n where user_id = auth.uid() and day = current_date;
    delete from public.paper_usage where user_id = auth.uid() and day < current_date - 7;
  end if;
  return v;
end $$;

create or replace function public.practice_catalog(p_levels text[] default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  perform public.practice_guard();
  with every_q as (  -- every question, repeats included (used for the paper counts)
    select q.id, q.type, q.dup_key, q.chapter_code, q.paper_id, q.off_syllabus, q.difficulty
      from public.questions q
      left join public.chapters c on c.code = q.chapter_code
      left join public.papers p on p.id = q.paper_id
     where q.is_active and (q.type <> 'mcq' or q.answer is not null)
       and public.practice_level_ok(q.level::text, c.levels::text[], p_levels)),
  qs as (       -- one copy of each repeated question (used for the topic counts)
    select distinct on (e.dup_key, e.type) e.*
      from every_q e left join public.papers p on p.id = e.paper_id
     order by e.dup_key, e.type, p.year desc nulls last, p.code desc),
  mine_m as (select distinct on (a.dup_key) a.dup_key, pm.correct
               from public.practice_mcq pm join public.questions a on a.id = pm.question_id
              where pm.student_id = auth.uid() order by a.dup_key, pm.updated_at desc),
  mine_w as (select distinct a.dup_key
               from public.practice_written pw join public.questions a on a.id = pw.question_id
              where pw.student_id = auth.uid() and pw.done)
  select jsonb_build_object(
    'my_levels', to_jsonb(public.practice_my_levels()),
    'chapters', coalesce((
      select jsonb_agg(jsonb_build_object('code', c.code, 'name', c.name, 'block', c.block, 'course', c.course,
               'levels', to_jsonb(c.levels), 'mcq', x.mcq, 'written', x.written, 'practical', x.practical,
               'old', jsonb_build_object('mcq', x.o_mcq, 'written', x.o_written, 'practical', x.o_practical, 'tried', x.o_tried, 'correct', x.o_right, 'done', x.o_done), 'tried', x.tried, 'correct', x.right_now, 'done', x.done)
             order by c.sort_order, c.code)
        from public.chapters c
        join lateral (
          select count(*) filter (where qs.off_syllabus is null and qs.type = 'mcq') mcq, count(*) filter (where qs.off_syllabus is null and qs.type::text not in ('mcq', 'practical')) written, count(*) filter (where qs.off_syllabus is null and qs.type::text = 'practical') practical,
                 count(*) filter (where qs.off_syllabus is not null and qs.type = 'mcq') o_mcq, count(*) filter (where qs.off_syllabus is not null and qs.type::text not in ('mcq', 'practical')) o_written,
                 count(*) filter (where qs.off_syllabus is not null and qs.type::text = 'practical') o_practical,
                 count(mm.dup_key) filter (where qs.off_syllabus is null) tried, count(*) filter (where mm.correct and qs.off_syllabus is null) right_now, count(mw.dup_key) filter (where qs.off_syllabus is null) done,
                 count(mm.dup_key) filter (where qs.off_syllabus is not null) o_tried, count(*) filter (where mm.correct and qs.off_syllabus is not null) o_right, count(mw.dup_key) filter (where qs.off_syllabus is not null) o_done
            from qs left join mine_m mm on mm.dup_key = qs.dup_key and qs.type = 'mcq' left join mine_w mw on mw.dup_key = qs.dup_key and qs.type <> 'mcq'
           where qs.chapter_code = c.code) x on x.mcq + x.written + x.practical + x.o_mcq + x.o_written + x.o_practical > 0), '[]'::jsonb),
    'papers', coalesce((
      select jsonb_agg(jsonb_build_object('code', p.code, 'year', p.year, 'session', p.session, 'paper_number', p.paper_number,
               'variant', p.variant, 'mcq', x.mcq, 'written', x.written, 'practical', x.practical, 'tried', x.tried)
             order by p.year desc nulls last, p.code)
        from public.papers p
        join lateral (
          select count(*) filter (where qs.type = 'mcq') mcq, count(*) filter (where qs.type::text not in ('mcq', 'practical')) written, count(*) filter (where qs.type::text = 'practical') practical, count(mm.dup_key) tried
            from every_q qs left join mine_m mm on mm.dup_key = qs.dup_key and qs.type = 'mcq' where qs.paper_id = p.id) x on x.mcq + x.written + x.practical > 0), '[]'::jsonb),
    'stats', public.practice_stats())
  into v;
  return v;
end $$;

create or replace function public.guest_catalog(p_levels text[] default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb;
begin
  perform public.guest_take('views');
  with locked as (select dup_key from public.guest_locked_keys()),
  every_q as (  -- every question, repeats included (used for the paper counts)
    select q.id, q.type, q.dup_key, q.chapter_code, q.paper_id, q.off_syllabus
      from public.questions q
      left join public.chapters c on c.code = q.chapter_code
      left join public.papers p on p.id = q.paper_id
     where q.is_active and (q.type <> 'mcq' or q.answer is not null)
       and public.practice_level_ok(q.level::text, c.levels::text[], p_levels)
       and not exists (select 1 from locked l where l.dup_key = q.dup_key)),
  qs as (       -- one copy of each repeated question (used for the topic counts)
    select distinct on (e.dup_key, e.type) e.*
      from every_q e left join public.papers p on p.id = e.paper_id
     order by e.dup_key, e.type, p.year desc nulls last, p.code desc)
  select jsonb_build_object(
    'chapters', coalesce((
      select jsonb_agg(jsonb_build_object('code', c.code, 'name', c.name, 'block', c.block, 'course', c.course,
               'levels', to_jsonb(c.levels), 'mcq', x.mcq, 'written', x.written, 'practical', x.practical,
               'old', jsonb_build_object('mcq', x.o_mcq, 'written', x.o_written, 'practical', x.o_practical)) order by c.sort_order, c.code)
        from public.chapters c
        join lateral (select count(*) filter (where qs.off_syllabus is null and qs.type = 'mcq') mcq, count(*) filter (where qs.off_syllabus is null and qs.type::text not in ('mcq', 'practical')) written, count(*) filter (where qs.off_syllabus is null and qs.type::text = 'practical') practical,
                 count(*) filter (where qs.off_syllabus is not null and qs.type = 'mcq') o_mcq, count(*) filter (where qs.off_syllabus is not null and qs.type::text not in ('mcq', 'practical')) o_written,
                 count(*) filter (where qs.off_syllabus is not null and qs.type::text = 'practical') o_practical
                        from qs where qs.chapter_code = c.code) x on x.mcq + x.written + x.practical + x.o_mcq + x.o_written + x.o_practical > 0), '[]'::jsonb),
    'papers', coalesce((
      select jsonb_agg(jsonb_build_object('code', p.code, 'year', p.year, 'session', p.session, 'paper_number', p.paper_number,
               'variant', p.variant, 'mcq', x.mcq, 'written', x.written, 'practical', x.practical) order by p.year desc nulls last, p.code)
        from public.papers p
        join lateral (select count(*) filter (where qs.type = 'mcq') mcq, count(*) filter (where qs.type::text not in ('mcq', 'practical')) written, count(*) filter (where qs.type::text = 'practical') practical
                        from every_q qs where qs.paper_id = p.id) x on x.mcq + x.written + x.practical > 0), '[]'::jsonb),
    'per_call', coalesce((select (value ->> 'per_call')::int from public.portal_settings where key = 'guest'), 20))
  into v;
  return v;
end $$;

create or replace function public.worksheet_catalog(p_levels text[] default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'Staff only'; end if;
  return (
    with every_q as (  -- every question, repeats included (used for the paper counts)
      select q.id, q.type, q.dup_key, q.chapter_code, q.paper_id, q.off_syllabus
        from public.questions q
        left join public.chapters c on c.code = q.chapter_code
        left join public.papers p on p.id = q.paper_id
       where q.is_active and public.practice_level_ok(q.level::text, c.levels::text[], p_levels)),
    qs as (       -- one copy of each repeated question (used for the topic counts)
      select distinct on (e.dup_key, e.type) e.*
        from every_q e left join public.papers p on p.id = e.paper_id
       order by e.dup_key, e.type, p.year desc nulls last, p.code desc)
    select jsonb_build_object(
      'chapters', coalesce((
        select jsonb_agg(jsonb_build_object('code', c.code, 'name', c.name, 'block', c.block, 'course', c.course,
                 'mcq', x.mcq, 'written', x.written, 'practical', x.practical,
               'old', jsonb_build_object('mcq', x.o_mcq, 'written', x.o_written, 'practical', x.o_practical)) order by c.sort_order, c.code)
          from public.chapters c
          join lateral (select count(*) filter (where qs.off_syllabus is null and qs.type = 'mcq') mcq, count(*) filter (where qs.off_syllabus is null and qs.type::text not in ('mcq', 'practical')) written, count(*) filter (where qs.off_syllabus is null and qs.type::text = 'practical') practical,
                 count(*) filter (where qs.off_syllabus is not null and qs.type = 'mcq') o_mcq, count(*) filter (where qs.off_syllabus is not null and qs.type::text not in ('mcq', 'practical')) o_written,
                 count(*) filter (where qs.off_syllabus is not null and qs.type::text = 'practical') o_practical
                          from qs where qs.chapter_code = c.code) x on x.mcq + x.written + x.practical + x.o_mcq + x.o_written + x.o_practical > 0), '[]'::jsonb),
      'papers', coalesce((
        select jsonb_agg(jsonb_build_object('code', p.code, 'year', p.year, 'session', p.session, 'paper_number', p.paper_number,
                 'variant', p.variant, 'mcq', x.mcq, 'written', x.written, 'practical', x.practical) order by p.year desc nulls last, p.code)
          from public.papers p
          join lateral (select count(*) filter (where qs.type = 'mcq') mcq, count(*) filter (where qs.type::text not in ('mcq', 'practical')) written, count(*) filter (where qs.type::text = 'practical') practical
                          from every_q qs where qs.paper_id = p.id) x on x.mcq + x.written + x.practical > 0), '[]'::jsonb),
      'per_call', 100));
end $$;

create or replace function public.paper_catalog(p_levels text[] default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_staff boolean := public.is_staff();
begin
  if auth.uid() is null then perform public.guest_take('views'); end if;
  return (
    with locked as (select k.dup_key from public.guest_locked_keys() k where not v_staff),
    every_q as (  -- every question, repeats included (used for the paper counts)
      select q.id, q.type, q.dup_key, q.chapter_code, q.paper_id, q.off_syllabus
        from public.questions q
        left join public.chapters c on c.code = q.chapter_code
        left join public.papers p on p.id = q.paper_id
       where q.is_active and public.practice_level_ok(q.level::text, c.levels::text[], p_levels)
         and not exists (select 1 from locked l where l.dup_key = q.dup_key)),
    qs as (       -- one copy of each repeated question (used for the topic counts)
      select distinct on (e.dup_key, e.type) e.*
        from every_q e left join public.papers p on p.id = e.paper_id
       order by e.dup_key, e.type, p.year desc nulls last, p.code desc)
    select jsonb_build_object(
      'chapters', coalesce((
        select jsonb_agg(jsonb_build_object('code', c.code, 'name', c.name, 'block', c.block, 'course', c.course,
                 'mcq', x.mcq, 'written', x.written, 'practical', x.practical,
               'old', jsonb_build_object('mcq', x.o_mcq, 'written', x.o_written, 'practical', x.o_practical)) order by c.sort_order, c.code)
          from public.chapters c
          join lateral (select count(*) filter (where qs.off_syllabus is null and qs.type = 'mcq') mcq, count(*) filter (where qs.off_syllabus is null and qs.type::text not in ('mcq', 'practical')) written, count(*) filter (where qs.off_syllabus is null and qs.type::text = 'practical') practical,
                 count(*) filter (where qs.off_syllabus is not null and qs.type = 'mcq') o_mcq, count(*) filter (where qs.off_syllabus is not null and qs.type::text not in ('mcq', 'practical')) o_written,
                 count(*) filter (where qs.off_syllabus is not null and qs.type::text = 'practical') o_practical
                          from qs where qs.chapter_code = c.code) x on x.mcq + x.written + x.practical + x.o_mcq + x.o_written + x.o_practical > 0), '[]'::jsonb),
      'years', coalesce((select jsonb_agg(y order by y desc) from (
                 select distinct p.year y from every_q qs join public.papers p on p.id = qs.paper_id where p.year is not null) z), '[]'::jsonb),
      'per_call', case when auth.uid() is null then 20 else 60 end,
      'left', case when v_staff or auth.uid() is null then null else greatest(0,
                 coalesce((select (value ->> 'questions_day')::int from public.portal_settings where key = 'papers'), 500)
                 - coalesce((select u.n from public.paper_usage u where u.user_id = auth.uid() and u.day = current_date), 0)) end));
end $$;

create or replace function public.pyq_public(q public.questions)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', q.id, 'type', q.type, 'stem', q.stem, 'options', q.options, 'images', q.images,
    'marks', q.marks, 'difficulty', q.difficulty, 'chapter_code', q.chapter_code, 'question_number', q.question_number,
    'shuffle_choices', q.shuffle_choices, 'off', q.off_syllabus,
    'paper', (select p.code from public.papers p where p.id = q.paper_id),
    'year', (select p.year from public.papers p where p.id = q.paper_id))
$$;

create or replace function public.pyq_counts(p_course uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(ch.id, x.n), '{}'::jsonb) || jsonb_build_object('old', coalesce(jsonb_object_agg(ch.id, x.old) filter (where x.old > 0), '{}'::jsonb))
  from public.course_chapters ch
  join lateral (select count(distinct q.dup_key) filter (where q.off_syllabus is null) n, count(distinct q.dup_key) filter (where q.off_syllabus is not null) old
                  from public.questions q
                 where q.is_active and q.type = 'mcq' and q.answer is not null
                   and q.chapter_code = any (array_remove(ch.syllabus_codes || ch.syllabus_code, null))) x on true
  where ch.course_id = p_course and public.can_view_course(p_course) and (ch.published or public.is_staff())
$$;

create or replace function public.pyq_questions(p_chapter uuid, p_filter text default 'all', p_difficulty int default null, p_old boolean default false)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_codes text[] := public.chapter_codes(p_chapter);
begin
  if v_codes is null then raise exception 'Chapter not found'; end if;
  return coalesce((
    select jsonb_agg(public.pyq_public(q) || jsonb_build_object('mine',
             case when pp.question_id is null then null else jsonb_build_object('choice', pp.choice, 'correct', pp.correct) end)
           order by p.year desc nulls last, p.code, q.question_number)
    from (select distinct on (q0.dup_key) q0.*
            from public.questions q0
            left join public.papers p0 on p0.id = q0.paper_id
           where q0.is_active and q0.type = 'mcq' and q0.answer is not null and q0.chapter_code = any (v_codes)
             and (p_old or q0.off_syllabus is null)
           order by q0.dup_key, p0.year desc nulls last, p0.code desc) q
    left join public.papers p on p.id = q.paper_id
    left join public.pyq_practice pp on pp.question_id = q.id and pp.student_id = auth.uid()
    where not public.question_locked_for_me(q.id)
      and (p_difficulty is null or q.difficulty = p_difficulty)
      and (p_filter = 'all' or (p_filter = 'new' and pp.question_id is null) or (p_filter = 'wrong' and pp.correct = false))
  ), '[]'::jsonb);
end $$;

create or replace function public.start_topic_quiz(p_chapter uuid, p_size int default 20, p_old boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_codes text[] := public.chapter_codes(p_chapter);
  v_quiz public.topic_quizzes%rowtype;
  v_ids uuid[];
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if v_codes is null then raise exception 'Chapter not found'; end if;
  select * into v_quiz from public.topic_quizzes
   where student_id = auth.uid() and chapter_id = p_chapter and submitted_at is null and started_at > now() - interval '2 hours'
   order by started_at desc limit 1;
  if not found then
    select array_agg(id) into v_ids from (
      select id from (
        select distinct on (q.dup_key) q.id, random() as r
          from public.questions q
         where q.is_active and q.type = 'mcq' and q.answer is not null and q.chapter_code = any (v_codes)
           and (p_old or q.off_syllabus is null)
           and not public.question_locked_for_me(q.id)
         order by q.dup_key, random()) one_each
      order by r limit least(greatest(coalesce(p_size, 20), 5), 40)) t;
    if v_ids is null then raise exception 'No past paper MCQs are linked to this topic yet'; end if;
    insert into public.topic_quizzes (student_id, chapter_id, course_id, question_ids, total)
    values (auth.uid(), p_chapter, (select course_id from public.course_chapters where id = p_chapter), v_ids, cardinality(v_ids))
    returning * into v_quiz;
  end if;
  return jsonb_build_object('quiz_id', v_quiz.id, 'started_at', v_quiz.started_at, 'answers', v_quiz.answers,
    'questions', (select jsonb_agg(public.pyq_public(q) order by array_position(v_quiz.question_ids, q.id))
                  from public.questions q where q.id = any (v_quiz.question_ids)));
end $$;

-- ---------- 4. Nikhil's Physics classes ---------------------------------
create or replace function public.bw_add(p_batch uuid, p_students uuid[])
returns int language plpgsql security definer set search_path = '' as $$
declare v_ids uuid[]; v_n int;
begin
  if not public.is_admin() then raise exception 'Only the admin can add learners to Nikhil''s Physics class.'; end if;
  if public.batch_cohort(p_batch) is distinct from 'bw' then raise exception 'Choose one of Nikhil''s Physics classes.'; end if;
  select coalesce(array_agg(id), '{}') into v_ids from public.profiles where id = any (p_students) and role = 'student';
  delete from public.batch_students s using public.batches b
   where s.batch_id = b.id and b.cohort = 'general' and s.student_id = any (v_ids);
  insert into public.batch_students (batch_id, student_id) select p_batch, x from unnest(v_ids) x on conflict do nothing;
  get diagnostics v_n = row_count;
  update public.class_join_requests set status = 'approved', decided_by = auth.uid(), decided_at = now()
   where batch_id = p_batch and student_id = any (v_ids) and status = 'pending';
  return v_n;
end $$;

create or replace function public.bw_remove(p_batch uuid, p_student uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Only the admin can change Nikhil''s Physics classes.'; end if;
  if public.batch_cohort(p_batch) is distinct from 'bw' then raise exception 'Choose one of Nikhil''s Physics classes.'; end if;
  delete from public.batch_students where batch_id = p_batch and student_id = p_student;
end $$;

create or replace function public.bw_report(p_batch uuid default null, p_from date default null, p_to date default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  f timestamptz := coalesce(p_from::timestamptz, '-infinity');
  t timestamptz := coalesce((p_to + 1)::timestamptz, 'infinity');
begin
  if not public.is_admin() then raise exception 'Only the admin can see these reports.'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.full_name, 'login', p.username, 'code', p.student_code, 'active', p.is_active,
        'batch', b.id, 'class', b.name, 'level', b.level,
        'tests', a.n, 'avg', a.avg, 'tests_list', a.list, 'set', st.n, 'missed', st.missed,
        'written', w.n, 'written_avg', w.avg, 'pages', g.n, 'missions', m.n,
        'last', greatest(a.last, w.last, g.last, m.last)) order by b.name, p.full_name)
      from public.batches b
      join public.batch_students s on s.batch_id = b.id
      join public.profiles p on p.id = s.student_id
      -- Each test counts once, with its best finished attempt.
      left join lateral (
        select count(*) n, round(avg(x.pct), 1) avg, max(x.at) last,
               jsonb_agg(jsonb_build_object('title', x.title, 'pct', x.pct, 'at', x.at) order by x.at desc) list
          from (select distinct on (k.assignment_id) te.title, round(100 * k.score / nullif(k.max_score, 0), 1) pct, coalesce(k.submitted_at, k.started_at) at
                  from public.attempts k join public.tests te on te.id = k.test_id
                 where k.student_id = p.id and k.status <> 'in_progress' and coalesce(k.submitted_at, k.started_at) >= f and coalesce(k.submitted_at, k.started_at) < t
                 order by k.assignment_id, k.score / nullif(k.max_score, 0) desc nulls last) x) a on true
      left join lateral (
        select count(*) n, count(*) filter (where z.due_at < now() and not exists (
                 select 1 from public.attempts k where k.assignment_id = z.id and k.student_id = p.id and k.status <> 'in_progress')) missed
          from public.assignments z
         where (z.batch_id = b.id or z.student_id = p.id) and z.open_at <= now() and z.open_at >= f and z.open_at < t) st on true
      left join lateral (
        select count(*) n, round(avg(100 * u.score / nullif(u.total, 0)) filter (where u.status = 'marked'), 1) avg, max(u.submitted_at) last
          from public.task_submissions u where u.student_id = p.id and u.status in ('submitted', 'marked') and u.submitted_at >= f and u.submitted_at < t) w on true
      left join lateral (
        select count(*) filter (where v.status = 'done') n, max(v.updated_at) last
          from public.page_progress v where v.student_id = p.id and v.updated_at >= f and v.updated_at < t) g on true
      left join lateral (
        select count(*) n, max(v.updated_at) last
          from public.sim_progress v where v.student_id = p.id and v.updated_at >= f and v.updated_at < t) m on true
     where b.cohort = 'bw' and not b.archived and (p_batch is null or b.id = p_batch)), '[]'::jsonb);
end $$;

create or replace function public.trg_batch_student_one_cohort()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_cohort text := (select cohort from public.batches where id = new.batch_id);
begin
  if exists (select 1 from public.batch_students s join public.batches b on b.id = s.batch_id
              where s.student_id = new.student_id and b.cohort <> v_cohort) then
    raise exception 'This learner is still in an old General class. Remove them from it first.';
  end if;
  return new;
end $$;

create or replace function public.trg_batch_cohort_locked()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.cohort <> old.cohort and exists (select 1 from public.batch_students where batch_id = old.id) then
    raise exception 'Move the learners out before changing the group of this class.';
  end if;
  return new;
end $$;

-- One general group for everyone else: the old General classes are put away.
update public.batches set archived = true, signup_open = false where cohort = 'general' and (not archived or signup_open);

do $$
declare r record; v_id uuid; v_name text;
begin
  for r in select * from (values ('igcse1', 'Sec 3'), ('igcse2', 'Sec 4'), ('as', 'Sec 5'), ('a2', 'Sec 6')) v(lvl, sec) loop
    v_name := 'Nikhil''s Physics class · ' || r.sec;
    continue when exists (select 1 from public.batches where name = v_name);
    select id into v_id from public.batches where cohort = 'bw' and level::text = r.lvl and not archived order by created_at limit 1;
    if v_id is null then
      insert into public.batches (name, level, cohort) values (v_name, r.lvl::public.course_level, 'bw');
    else
      update public.batches set name = v_name where id = v_id;
    end if;
  end loop;
end $$;
update public.batches set name = left(regexp_replace(name, 'brain\s*works', 'Nikhil''s Physics class', 'gi') || ' ' || left(id::text, 4), 120) where name ~* 'brain\s*works';
update public.batches set join_code = public.new_join_code() where cohort = 'bw' and not archived and join_code is null and name like 'Nikhil''s Physics class · %';

update public.courses set title = coalesce(nullif(trim(regexp_replace(title, '\s*brain\s*works''?s?\s*', ' ', 'gi')), ''), 'Physics'),
       subtitle = regexp_replace(subtitle, 'brain\s*works', 'Nikhil''s Physics class', 'gi'),
       description = regexp_replace(description, 'brain\s*works', 'Nikhil''s Physics class', 'gi')
 where concat_ws(' ', title, subtitle, description) ~* 'brain\s*works';
update public.announcements set title = regexp_replace(title, 'brain\s*works', 'Nikhil''s Physics class', 'gi'),
       body = regexp_replace(body, 'brain\s*works', 'Nikhil''s Physics class', 'gi')
 where concat_ws(' ', title, body) ~* 'brain\s*works';

-- ---------- 5. Privileges ------------------------------------------------
revoke execute on function public.practice_questions(text, text[], text[], text[], int[], int, text, text, text, int, boolean), public.guest_questions(text, text[], text[], text[], int[], int, text, text, int, uuid[], boolean), public.worksheet_questions(text, text[], text[], text[], int[], int, text, text, int, uuid[], boolean),
  public.paper_questions(text, text[], text[], int[], int, text, text, text, int, uuid[], uuid[], boolean), public.pyq_questions(uuid, text, int, boolean), public.start_topic_quiz(uuid, int, boolean),
  public.question_kind_ok(text, text), public.off_syllabus_topic(text, int, text, text, jsonb), public.trg_question_off_syllabus() from public, anon, authenticated;
grant execute on function public.practice_questions(text, text[], text[], text[], int[], int, text, text, text, int, boolean), public.guest_questions(text, text[], text[], text[], int[], int, text, text, int, uuid[], boolean), public.worksheet_questions(text, text[], text[], text[], int[], int, text, text, int, uuid[], boolean),
  public.paper_questions(text, text[], text[], int[], int, text, text, text, int, uuid[], uuid[], boolean), public.pyq_questions(uuid, text, int, boolean), public.start_topic_quiz(uuid, int, boolean) to authenticated, service_role;
grant execute on function public.guest_questions(text, text[], text[], text[], int[], int, text, text, int, uuid[], boolean), public.paper_questions(text, text[], text[], int[], int, text, text, text, int, uuid[], uuid[], boolean) to anon;
grant execute on function public.question_kind_ok(text, text), public.off_syllabus_topic(text, int, text, text, jsonb) to service_role;

notify pgrst, 'reload schema';

-- What you now have (page text that still says the old name must be edited by hand).
select 'class' what, name detail, coalesce('join code ' || join_code, '') more from public.batches where not archived
union all select 'out of syllabus', off_syllabus, count(*) || ' questions' from public.questions where off_syllabus is not null group by off_syllabus
union all select 'practical', 'questions', count(*)::text from public.questions where type::text = 'practical'
union all select 'page to edit', title, 'still says the old name' from public.course_pages where title || content ~* 'brain\s*works'
order by 1, 2;
