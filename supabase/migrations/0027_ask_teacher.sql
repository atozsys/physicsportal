-- 0027: "Ask teacher" on course pages, plus two small safety and speed changes.
-- Run once in the Supabase SQL Editor after 0001-0026. Safe to run again.
--
--  * requests.kind gets 'doubt' (a question about a course page) and requests.page_id
--    says which page. Rules stay as they are: a learner sees only their own, at most
--    10 a day (0017).
--  * Picture folders: visitors can still open every picture by its address (both
--    buckets are public), but can no longer LIST all the files in them, for example
--    the figures of questions in a test that has not been set yet.
--  * Indexes for look-ups that ran on every question shown (is it in a running test?).

alter type public.request_kind add value if not exists 'doubt';
alter table public.requests add column if not exists page_id uuid references public.course_pages (id) on delete set null;

drop policy if exists "question images read" on storage.objects;
create policy "question images read" on storage.objects for select to authenticated
  using (bucket_id = 'question-images' and public.is_staff());
drop policy if exists "course media read" on storage.objects;
create policy "course media read" on storage.objects for select to authenticated
  using (bucket_id = 'course-media' and public.is_staff());

create index if not exists test_questions_question_idx on public.test_questions (question_id);
create index if not exists assignments_test_idx on public.assignments (test_id);
create index if not exists comments_attempt_idx on public.comments (attempt_id);

notify pgrst, 'reload schema';
