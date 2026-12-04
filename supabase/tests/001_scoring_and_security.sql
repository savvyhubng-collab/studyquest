-- Run after schema.sql and migrations 002 through 016. Read-only; fails fast.
do $$
begin
  if to_regprocedure('public._score(uuid,uuid,jsonb,boolean,boolean)') is null then raise exception '_score function is missing'; end if;
  if to_regprocedure('public.check_practice_answer(uuid,text)') is null then raise exception 'practice feedback function is missing'; end if;
  if to_regprocedure('public.my_exam_readiness()') is null then raise exception 'exam readiness function is missing'; end if;
  if to_regprocedure('public.start_diagnostic()') is null then raise exception 'diagnostic start function is missing'; end if;
  if to_regprocedure('public.submit_diagnostic(uuid,jsonb)') is null then raise exception 'diagnostic scoring function is missing'; end if;
  if to_regprocedure('public.my_exam_readiness_with_diagnostics()') is null then raise exception 'diagnostic readiness function is missing'; end if;
  if to_regprocedure('public.my_gamification()') is null then raise exception 'gamification function is missing'; end if;
  if to_regprocedure('public.claim_quest(text)') is null then raise exception 'quest claim function is missing'; end if;
  if to_regprocedure('public.get_quiz(uuid,integer)') is null then raise exception 'quiz delivery function is missing'; end if;
end $$;
do $$
declare definition text;
begin
  select pg_get_functiondef('public._score(uuid,uuid,jsonb,boolean,boolean)'::regprocedure) into definition;
  if definition not like '%numeric_tolerance%' then raise exception '_score does not support numeric tolerance'; end if;
  if definition not like '%fill_blank%' then raise exception '_score does not normalize fill-in answers'; end if;
  if definition not like '%c_cap constant int := 200%' then raise exception 'daily XP cap is not 200'; end if;
end $$;
do $$
begin
  if not exists(select 1 from information_schema.columns where table_schema='public' and table_name='questions' and column_name='question_type') then raise exception 'questions.question_type is missing'; end if;
  if not exists(select 1 from information_schema.columns where table_schema='public' and table_name='question_answers' and column_name='numeric_tolerance') then raise exception 'numeric_tolerance is missing'; end if;
  if to_regclass('public.diagnostic_runs') is null or to_regclass('public.diagnostic_answers') is null then raise exception 'diagnostic tables are missing'; end if;
  if to_regclass('public.quest_claims') is null or to_regclass('public.user_unlocks') is null then raise exception 'reward tables are missing'; end if;
  if to_regclass('public.question_versions') is null or to_regclass('public.question_reports') is null or to_regclass('public.question_images') is null then raise exception 'content quality tables are missing'; end if;
  if to_regprocedure('public.preview_question_import(jsonb)') is null or to_regprocedure('public.archive_question(uuid)') is null then raise exception 'content quality functions are missing'; end if;
  if position('INSUFFICIENT_POINTS' in pg_get_functiondef('public.update_my_profile(text,uuid,text,text)'::regprocedure))=0 then raise exception 'class-change XP charge is missing'; end if;
  if not exists(select 1 from information_schema.columns where table_schema='public' and table_name='questions' and column_name='performance_difficulty') then raise exception 'performance difficulty is missing'; end if;
  if not exists(select 1 from pg_constraint where conname='questions_question_type_check' and pg_get_constraintdef(oid) like '%image_labeling%') then raise exception 'complete question types are missing'; end if;
  if has_table_privilege('anon','public.question_answers','select') then raise exception 'anon must never read answer keys'; end if;
end $$;
select 'StudyQuest SQL smoke tests passed' as result;
