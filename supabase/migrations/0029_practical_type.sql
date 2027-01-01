-- =====================================================================
-- 0029: a third kind of question, "practical" (practical skills papers).
-- Run once in the Supabase SQL Editor, BEFORE 0030. Safe to run again.
-- It is a file on its own because Postgres cannot use a new kind in the
-- same run that adds it.
-- =====================================================================
alter type public.question_type add value if not exists 'practical';
