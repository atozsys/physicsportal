-- =====================================================================
-- 0031: topics for the practical papers.
-- Run once in the Supabase SQL Editor AFTER 0030. Safe to run again.
--
-- Every practical question sat in one chapter per paper ("Practical skills").
-- Now each level has its own practical topics:
--   IGCSE Papers 5 and 6 : IP11 to IP14
--   AS Paper 3           : AP11 to AP16
--   A Level Paper 5      : AP21 to AP27
-- "General physics" = measurement, density, forces, moments, motion.
-- There is no question on nuclear physics in these papers, so no such topic.
-- Only questions still in IP1, AP1 or AP2 are moved: a chapter chosen by hand
-- is kept. Questions imported later are sorted by a trigger. Nothing is deleted.
-- =====================================================================

insert into public.chapters (code, name, block, course, levels, sort_order)
select v.code, v.name, v.block, c.course, c.levels, v.sort_order
  from (values
    ('IP11', 'General physics (practical)',             'IGCSE practical: Papers 5 and 6', 'IP1', 91),
    ('IP12', 'Thermal physics (practical)',             'IGCSE practical: Papers 5 and 6', 'IP1', 92),
    ('IP13', 'Light and lenses (practical)',            'IGCSE practical: Papers 5 and 6', 'IP1', 93),
    ('IP14', 'Electricity (practical)',                 'IGCSE practical: Papers 5 and 6', 'IP1', 94),
    ('AP11', 'General physics (practical)',             'AS Level practical: Paper 3',    'AP1', 131),
    ('AP12', 'Springs and materials (practical)',       'AS Level practical: Paper 3',    'AP1', 132),
    ('AP13', 'Oscillations (practical)',                'AS Level practical: Paper 3',    'AP1', 133),
    ('AP14', 'Electricity and magnetism (practical)',   'AS Level practical: Paper 3',    'AP1', 134),
    ('AP15', 'Thermal physics (practical)',             'AS Level practical: Paper 3',    'AP1', 135),
    ('AP16', 'Light and lenses (practical)',            'AS Level practical: Paper 3',    'AP1', 136),
    ('AP21', 'General physics (practical)',             'A Level practical: Paper 5',     'AP2', 141),
    ('AP22', 'Oscillations (practical)',                'A Level practical: Paper 5',     'AP2', 142),
    ('AP23', 'Sound, waves and light (practical)',      'A Level practical: Paper 5',     'AP2', 143),
    ('AP24', 'Electricity and capacitors (practical)',  'A Level practical: Paper 5',     'AP2', 144),
    ('AP25', 'Magnetism and induction (practical)',     'A Level practical: Paper 5',     'AP2', 145),
    ('AP26', 'Thermal physics and gases (practical)',   'A Level practical: Paper 5',     'AP2', 146),
    ('AP27', 'Stars and space (practical)',             'A Level practical: Paper 5',     'AP2', 147)
  ) v(code, name, block, parent, sort_order)
  join public.chapters c on c.code = v.parent
on conflict (code) do nothing;

-- The topic of one practical question: the list first (every question from 2022
-- to 2026, sorted by reading it), then words in the question for new papers.
create or replace function public.practical_topic(p_chapter text, p_paper text, p_number int, p_stem text)
returns text language plpgsql immutable set search_path = '' as $$
declare v text; s text := left(regexp_replace(coalesce(p_stem, ''), '\{\{.*?\}\}', ' ', 'g'), 700);
begin
  select m.code into v from (values
      ('IP11', '0625/52/F/M/22-1 0625/62/F/M/22-1 0625/52/F/M/23-1 0625/52/F/M/23-4 0625/62/F/M/23-1 0625/62/F/M/23-4 0625/52/F/M/24-1 0625/62/F/M/24-1
        0625/52/F/M/25-1 0625/62/F/M/25-1 0625/52/F/M/26-1 0625/52/F/M/26-2 0625/62/F/M/26-1 0625/62/F/M/26-2 0625/51/M/J/22-1 0625/51/M/J/22-4
        0625/52/M/J/22-1 0625/53/M/J/22-1 0625/61/M/J/22-1 0625/61/M/J/22-4 0625/62/M/J/22-1 0625/63/M/J/22-1 0625/51/M/J/23-1 0625/52/M/J/23-1
        0625/53/M/J/23-1 0625/61/M/J/23-1 0625/62/M/J/23-1 0625/63/M/J/23-1 0625/51/M/J/24-1 0625/51/M/J/24-4 0625/52/M/J/24-1 0625/52/M/J/24-4
        0625/53/M/J/24-1 0625/61/M/J/24-1 0625/61/M/J/24-4 0625/62/M/J/24-1 0625/62/M/J/24-4 0625/63/M/J/24-1 0625/51/M/J/25-1 0625/52/M/J/25-1
        0625/53/M/J/25-1 0625/61/M/J/25-1 0625/62/M/J/25-1 0625/63/M/J/25-1 0625/51/M/J/26-1 0625/52/M/J/26-1 0625/52/M/J/26-4 0625/53/M/J/26-1
        0625/53/M/J/26-4 0625/61/M/J/26-1 0625/62/M/J/26-1 0625/62/M/J/26-4 0625/63/M/J/26-1 0625/63/M/J/26-2 0625/51/O/N/22-1 0625/51/O/N/22-4
        0625/52/O/N/22-3 0625/53/O/N/22-1 0625/53/O/N/22-4 0625/61/O/N/22-1 0625/61/O/N/22-4 0625/62/O/N/22-3 0625/63/O/N/22-1 0625/63/O/N/22-4
        0625/51/O/N/23-1 0625/52/O/N/23-1 0625/53/O/N/23-1 0625/61/O/N/23-1 0625/62/O/N/23-1 0625/63/O/N/23-1 0625/51/O/N/24-1 0625/52/O/N/24-1
        0625/53/O/N/24-4 0625/61/O/N/24-1 0625/62/O/N/24-1 0625/63/O/N/24-4 0625/51/O/N/25-1 0625/52/O/N/25-4 0625/53/O/N/25-1 0625/61/O/N/25-1
        0625/62/O/N/25-4 0625/63/O/N/25-1'),
      ('IP12', '0625/52/F/M/22-2 0625/52/F/M/22-4 0625/62/F/M/22-2 0625/62/F/M/22-4 0625/52/F/M/23-2 0625/62/F/M/23-2 0625/52/F/M/24-4 0625/62/F/M/24-4
        0625/52/F/M/25-2 0625/62/F/M/25-2 0625/52/F/M/26-4 0625/62/F/M/26-4 0625/51/M/J/22-2 0625/52/M/J/22-4 0625/53/M/J/22-2 0625/61/M/J/22-2
        0625/62/M/J/22-4 0625/63/M/J/22-2 0625/51/M/J/23-2 0625/52/M/J/23-2 0625/53/M/J/23-4 0625/61/M/J/23-2 0625/62/M/J/23-2 0625/63/M/J/23-4
        0625/53/M/J/24-2 0625/63/M/J/24-2 0625/51/M/J/25-2 0625/52/M/J/25-4 0625/53/M/J/25-2 0625/61/M/J/25-2 0625/62/M/J/25-4 0625/63/M/J/25-2
        0625/51/M/J/26-4 0625/52/M/J/26-2 0625/53/M/J/26-2 0625/61/M/J/26-4 0625/62/M/J/26-2 0625/63/M/J/26-4 0625/51/O/N/22-3 0625/52/O/N/22-1
        0625/53/O/N/22-2 0625/61/O/N/22-3 0625/62/O/N/22-1 0625/63/O/N/22-2 0625/51/O/N/23-4 0625/52/O/N/23-3 0625/53/O/N/23-2 0625/61/O/N/23-4
        0625/62/O/N/23-3 0625/63/O/N/23-2 0625/51/O/N/24-2 0625/52/O/N/24-4 0625/53/O/N/24-1 0625/61/O/N/24-2 0625/62/O/N/24-4 0625/63/O/N/24-1
        0625/51/O/N/25-4 0625/52/O/N/25-3 0625/53/O/N/25-4 0625/61/O/N/25-4 0625/62/O/N/25-3 0625/63/O/N/25-4'),
      ('IP13', '0625/52/F/M/22-3 0625/62/F/M/22-3 0625/52/F/M/24-3 0625/62/F/M/24-3 0625/52/F/M/25-3 0625/62/F/M/25-3 0625/52/M/J/22-3 0625/53/M/J/22-3
        0625/62/M/J/22-3 0625/63/M/J/22-3 0625/51/M/J/23-3 0625/52/M/J/23-3 0625/53/M/J/23-3 0625/61/M/J/23-3 0625/62/M/J/23-3 0625/63/M/J/23-3
        0625/51/M/J/24-3 0625/52/M/J/24-3 0625/53/M/J/24-3 0625/61/M/J/24-3 0625/62/M/J/24-3 0625/63/M/J/24-3 0625/51/M/J/25-3 0625/52/M/J/25-3
        0625/53/M/J/25-4 0625/61/M/J/25-3 0625/62/M/J/25-3 0625/63/M/J/25-4 0625/51/M/J/26-3 0625/61/M/J/26-3 0625/52/O/N/22-2 0625/62/O/N/22-2
        0625/51/O/N/23-3 0625/52/O/N/23-4 0625/53/O/N/23-3 0625/61/O/N/23-3 0625/62/O/N/23-4 0625/63/O/N/23-3 0625/51/O/N/24-3 0625/52/O/N/24-3
        0625/53/O/N/24-3 0625/61/O/N/24-3 0625/62/O/N/24-3 0625/63/O/N/24-3 0625/51/O/N/25-3 0625/52/O/N/25-1 0625/53/O/N/25-3 0625/61/O/N/25-3
        0625/62/O/N/25-1 0625/63/O/N/25-3'),
      ('IP14', '0625/52/F/M/23-3 0625/62/F/M/23-3 0625/52/F/M/24-2 0625/62/F/M/24-2 0625/52/F/M/25-4 0625/62/F/M/25-4 0625/52/F/M/26-3 0625/62/F/M/26-3
        0625/51/M/J/22-3 0625/52/M/J/22-2 0625/53/M/J/22-4 0625/61/M/J/22-3 0625/62/M/J/22-2 0625/63/M/J/22-4 0625/51/M/J/23-4 0625/52/M/J/23-4
        0625/53/M/J/23-2 0625/61/M/J/23-4 0625/62/M/J/23-4 0625/63/M/J/23-2 0625/51/M/J/24-2 0625/52/M/J/24-2 0625/53/M/J/24-4 0625/61/M/J/24-2
        0625/62/M/J/24-2 0625/63/M/J/24-4 0625/51/M/J/25-4 0625/52/M/J/25-2 0625/53/M/J/25-3 0625/61/M/J/25-4 0625/62/M/J/25-2 0625/63/M/J/25-3
        0625/51/M/J/26-2 0625/52/M/J/26-3 0625/53/M/J/26-3 0625/61/M/J/26-2 0625/62/M/J/26-3 0625/63/M/J/26-3 0625/51/O/N/22-2 0625/52/O/N/22-4
        0625/53/O/N/22-3 0625/61/O/N/22-2 0625/62/O/N/22-4 0625/63/O/N/22-3 0625/51/O/N/23-2 0625/52/O/N/23-2 0625/53/O/N/23-4 0625/61/O/N/23-2
        0625/62/O/N/23-2 0625/63/O/N/23-4 0625/51/O/N/24-4 0625/52/O/N/24-2 0625/53/O/N/24-2 0625/61/O/N/24-4 0625/62/O/N/24-2 0625/63/O/N/24-2
        0625/51/O/N/25-2 0625/52/O/N/25-2 0625/53/O/N/25-2 0625/61/O/N/25-2 0625/62/O/N/25-2 0625/63/O/N/25-2'),
      ('AP11', '9702/31/M/J/22-2 9702/31/M/J/23-1 9702/31/M/J/25-2 9702/31/O/N/22-2 9702/31/O/N/23-2 9702/31/O/N/24-1 9702/32/M/J/23-1 9702/32/M/J/23-2
        9702/32/M/J/24-2 9702/32/M/J/26-1 9702/32/M/J/26-2 9702/33/F/M/22-1 9702/33/F/M/23-1 9702/33/F/M/24-2 9702/33/F/M/26-1 9702/33/M/J/22-2
        9702/33/M/J/23-2 9702/33/M/J/24-1 9702/33/O/N/23-2 9702/33/O/N/24-2 9702/34/M/J/22-2 9702/34/M/J/24-1 9702/34/M/J/24-2 9702/34/M/J/25-2
        9702/34/O/N/22-1 9702/34/O/N/23-2 9702/34/O/N/24-1 9702/34/O/N/24-2 9702/34/O/N/25-1 9702/34/O/N/25-2 9702/35/M/J/25-2 9702/35/M/J/26-1
        9702/35/O/N/22-1 9702/35/O/N/23-2 9702/35/O/N/24-1 9702/35/O/N/25-1 9702/35/O/N/25-2 9702/36/O/N/24-1 9702/36/O/N/25-2 9702/37/M/J/26-2
        9702/38/M/J/26-1 9702/38/M/J/26-2'),
      ('AP12', '9702/31/O/N/25-2 9702/32/M/J/25-2 9702/33/M/J/24-2 9702/33/O/N/22-2 9702/36/O/N/23-2'),
      ('AP13', '9702/31/M/J/22-1 9702/31/M/J/23-2 9702/31/M/J/24-2 9702/31/M/J/25-1 9702/31/M/J/26-2 9702/31/O/N/22-1 9702/31/O/N/24-2 9702/31/O/N/25-1
        9702/32/M/J/22-2 9702/33/F/M/22-2 9702/33/F/M/24-1 9702/33/F/M/26-2 9702/33/M/J/23-1 9702/33/M/J/25-2 9702/33/O/N/23-1 9702/33/O/N/25-1
        9702/34/M/J/23-1 9702/34/M/J/25-1 9702/35/M/J/22-1 9702/35/M/J/23-2 9702/35/M/J/24-1 9702/35/M/J/25-1 9702/35/O/N/22-2 9702/35/O/N/24-2
        9702/36/O/N/22-1 9702/36/O/N/24-2 9702/36/O/N/25-1 9702/37/M/J/26-1'),
      ('AP14', '9702/31/M/J/24-1 9702/31/M/J/26-1 9702/31/O/N/23-1 9702/32/M/J/22-1 9702/32/M/J/24-1 9702/32/M/J/25-1 9702/33/F/M/25-1 9702/33/M/J/22-1
        9702/33/M/J/25-1 9702/33/O/N/22-1 9702/33/O/N/24-1 9702/33/O/N/25-2 9702/34/M/J/22-1 9702/34/O/N/22-2 9702/34/O/N/23-1 9702/35/M/J/22-2
        9702/35/M/J/23-1 9702/35/M/J/26-2 9702/35/O/N/23-1 9702/36/O/N/23-1'),
      ('AP15', '9702/33/F/M/25-2 9702/34/M/J/23-2'),
      ('AP16', '9702/33/F/M/23-2 9702/35/M/J/24-2 9702/36/O/N/22-2'),
      ('AP21', '9702/51/M/J/23-1 9702/51/O/N/23-2 9702/51/O/N/25-1 9702/52/F/M/23-1 9702/52/M/J/25-1 9702/52/O/N/23-1 9702/52/O/N/25-1 9702/53/M/J/26-2
        9702/54/M/J/25-1 9702/54/M/J/26-1 9702/54/O/N/25-1'),
      ('AP22', '9702/52/M/J/26-2 9702/53/M/J/26-1 9702/54/M/J/26-2'),
      ('AP23', '9702/51/M/J/24-2 9702/52/F/M/23-2 9702/52/F/M/24-1 9702/52/F/M/26-2 9702/52/M/J/24-2 9702/52/O/N/22-2 9702/52/O/N/24-2 9702/54/O/N/25-2'),
      ('AP24', '9702/51/M/J/22-1 9702/51/M/J/23-2 9702/51/M/J/25-2 9702/51/O/N/22-2 9702/51/O/N/24-2 9702/52/F/M/22-2 9702/52/F/M/24-2 9702/52/F/M/26-1
        9702/52/M/J/22-1 9702/52/M/J/25-2 9702/52/M/J/26-1 9702/52/O/N/23-2'),
      ('AP25', '9702/51/M/J/25-1 9702/51/O/N/22-1 9702/51/O/N/23-1 9702/51/O/N/24-1 9702/52/F/M/22-1 9702/52/F/M/25-1 9702/52/M/J/23-1 9702/52/M/J/24-1
        9702/52/O/N/22-1'),
      ('AP26', '9702/51/M/J/24-1 9702/52/F/M/25-2 9702/52/M/J/23-2 9702/52/O/N/24-1'),
      ('AP27', '9702/51/M/J/22-2 9702/51/O/N/25-2 9702/52/M/J/22-2 9702/52/O/N/25-2 9702/54/M/J/25-2')
    ) m(code, refs)
   where (p_paper || '-' || p_number) = any (regexp_split_to_array(m.refs, '\s+'))
     and left(m.code, 2) = left(p_chapter, 2) limit 1;
  if v is not null then return v; end if;

  if p_chapter = 'AP2' and s ~* '\m(stars?|galax\w+|planets?|moons?|luminosity)\M' then return 'AP27'; end if;
  if p_chapter = 'AP2' and s ~* '(magnet|flux|\mcoils?\M|induc)' then return 'AP25'; end if;
  if s ~* '(pendulum|oscillat|vibrat)' and s !~* '(sound|microphone|loudspeaker)' then
    return case p_chapter when 'IP1' then 'IP11' when 'AP1' then 'AP13' else 'AP22' end; end if;
  if s ~* '(circuit|resist(or|ance|ivity)|voltmeter|ammeter|capacit|\mlamp filament|diode|fuse|magnet)' and s !~* '(screen|focal|magnification|air resistance|rate of cooling)' then
    return case p_chapter when 'IP1' then 'IP14' when 'AP1' then 'AP14' else 'AP24' end; end if;
  if s ~* '(\mlens|refract|reflect|mirror|ray-trace|image|focal|optical|\mlight\M)' or (p_chapter = 'AP2' and s ~* '(sound|stationary wave|standing wave|microphone)') then
    return case p_chapter when 'IP1' then 'IP13' when 'AP1' then 'AP16' else 'AP23' end; end if;
  if s ~* '(cool(s|ing)|hot water|insulat|heat(s|ed|er|ing)?\M|boil(s|ing)? (?!tube)|evaporat|thermal|thermometer|temperature)' and s !~* '(squash ball|bounce)' then
    return case p_chapter when 'IP1' then 'IP12' when 'AP1' then 'AP15' else 'AP26' end; end if;
  if p_chapter = 'AP1' and s ~* '(rubber|elastic|extension of|deformation)' then return 'AP12'; end if;
  return case p_chapter when 'IP1' then 'IP11' when 'AP1' then 'AP11' else 'AP21' end;
end $$;

create or replace function public.trg_practical_topic()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.chapter_code in ('IP1', 'AP1', 'AP2') then
    new.chapter_code := public.practical_topic(new.chapter_code,
      (select p.code from public.papers p where p.id = new.paper_id), new.question_number, new.stem);
  end if;
  return new;
end $$;
drop trigger if exists question_practical_topic on public.questions;
create trigger question_practical_topic before insert or update of chapter_code on public.questions
  for each row execute function public.trg_practical_topic();

-- Move the questions already in the bank.
update public.questions q
   set chapter_code = public.practical_topic(q.chapter_code, (select p.code from public.papers p where p.id = q.paper_id), q.question_number, q.stem)
 where q.chapter_code in ('IP1', 'AP1', 'AP2');

-- What you should see: 17 topics with their number of questions.
select c.code, c.name, c.block, count(q.id) as questions
  from public.chapters c left join public.questions q on q.chapter_code = c.code
 where c.code ~ '^(IP|AP)[12][1-7]$'
 group by c.code, c.name, c.block, c.sort_order order by c.sort_order;
