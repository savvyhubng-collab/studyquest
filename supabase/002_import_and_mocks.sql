-- 002: CSV bulk import + timed mock exams. Run AFTER schema.sql (Supabase SQL Editor).

alter table attempts add column if not exists kind text not null default 'practice';
alter table attempts add column if not exists subject_id uuid references subjects;
alter table attempts add column if not exists time_limit_sec int;
alter table attempts add column if not exists started_at timestamptz;
alter table attempts add column if not exists finished_at timestamptz;

create table if not exists import_batches (
  id uuid primary key default gen_random_uuid(),
  uploaded_by uuid references profiles, file_name text, row_count int,
  created_at timestamptz default now()
);
alter table import_batches enable row level security;
drop policy if exists "batches admin" on import_batches;
create policy "batches admin" on import_batches for all using (is_admin()) with check (is_admin());

-- ---------- Shared scoring (internal: not callable from the app) ----------
create or replace function _score(p_uid uuid, p_attempt uuid, p_answers jsonb, p_mock boolean, p_allow_xp boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  a jsonb; v_correct text; v_expl text; v_ok boolean; v_first boolean;
  v_score int := 0; v_total int := 0; v_xp int := 0; v_gain int; v_bonus boolean := false;
  v_day date := (now() at time zone 'Africa/Lagos')::date;
  v_today int; v_last date; v_streak int; v_review jsonb := '[]'::jsonb;
  c_cap constant int := 200;
begin
  if jsonb_array_length(p_answers) > 60 then raise exception 'Too many answers'; end if;

  for a in select * from jsonb_array_elements(p_answers) loop
    select qa.correct_id, qa.explanation into v_correct, v_expl
    from question_answers qa join questions q on q.id = qa.question_id
    where qa.question_id = (a->>'question_id')::uuid and q.status = 'published';
    if v_correct is null then continue; end if;
    if exists (select 1 from attempt_answers where attempt_id = p_attempt and question_id = (a->>'question_id')::uuid) then continue; end if;

    v_total := v_total + 1;
    v_ok := (a->>'selected_id') = v_correct;
    if v_ok then
      v_score := v_score + 1;
      insert into question_progress (user_id, question_id, times_correct)
        values (p_uid, (a->>'question_id')::uuid, 1)
        on conflict (user_id, question_id) do update set times_correct = question_progress.times_correct + 1
        returning (question_progress.times_correct = 1) into v_first;
      v_xp := v_xp + case when v_first then 10 else 2 end;
    end if;

    insert into attempt_answers (attempt_id, question_id, selected_id, is_correct)
      values (p_attempt, (a->>'question_id')::uuid, a->>'selected_id', v_ok);
    v_review := v_review || jsonb_build_object(
      'question_id', a->>'question_id', 'selected_id', a->>'selected_id',
      'correct_id', v_correct, 'is_correct', v_ok, 'explanation', v_expl);
  end loop;

  -- Mock exams: +20 XP bonus for 70% or more
  if p_mock and p_allow_xp and v_total > 0 and v_score * 10 >= v_total * 7 then v_xp := v_xp + 20; v_bonus := true; end if;
  if not p_allow_xp then v_xp := 0; end if;

  select coalesce(sum(amount), 0) into v_today from xp_events
    where user_id = p_uid and created_at >= (date_trunc('day', now() at time zone 'Africa/Lagos')) at time zone 'Africa/Lagos';
  v_gain := greatest(0, least(v_xp, c_cap - v_today));

  select last_active_date, current_streak into v_last, v_streak from user_stats where user_id = p_uid;
  if v_last is distinct from v_day then
    v_streak := case when v_last = v_day - 1 then coalesce(v_streak, 0) + 1 else 1 end;
  end if;

  update user_stats set total_xp = total_xp + v_gain, current_streak = v_streak,
    longest_streak = greatest(longest_streak, v_streak), last_active_date = v_day
    where user_id = p_uid;
  if v_gain > 0 then insert into xp_events (user_id, amount, reason) values (p_uid, v_gain, case when p_mock then 'mock' else 'quiz' end); end if;
  update attempts set score = v_score, total = v_total, xp_earned = v_gain, finished_at = now(), submitted_at = now() where id = p_attempt;

  return jsonb_build_object('score', v_score, 'total', v_total, 'xp', v_gain, 'capped', v_gain < v_xp,
    'bonus', v_bonus, 'late', not p_allow_xp, 'streak', v_streak, 'review', v_review);
end $$;
revoke execute on function _score(uuid, uuid, jsonb, boolean, boolean) from public, anon, authenticated;

-- ---------- Practice quizzes now use the shared scorer ----------
create or replace function submit_attempt(p_topic uuid, p_answers jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_attempt uuid;
begin
  if v_uid is null then raise exception 'Please log in first'; end if;
  insert into attempts (user_id, topic_id) values (v_uid, p_topic) returning id into v_attempt;
  return _score(v_uid, v_attempt, p_answers, false, true);
end $$;

-- ---------- Timed mock exams (the server keeps the clock) ----------
create or replace function start_mock(p_subject uuid, p_level text, p_count int default 20) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_attempt uuid; v_qs jsonb; v_limit int;
begin
  if v_uid is null then raise exception 'Please log in first'; end if;
  select jsonb_agg(jsonb_build_object('id', x.id, 'body', x.body, 'image_url', x.image_url, 'options', x.options)) into v_qs
  from (select q.id, q.body, q.image_url, q.options
        from questions q join topics t on t.id = q.topic_id
        where t.subject_id = p_subject and t.class_level = p_level and q.status = 'published'
        order by random() limit least(greatest(p_count, 5), 50)) x;
  if v_qs is null then raise exception 'There are no published questions for this mock exam yet'; end if;
  v_limit := jsonb_array_length(v_qs) * 60;  -- 1 minute per question
  insert into attempts (user_id, kind, subject_id, time_limit_sec, started_at)
    values (v_uid, 'mock', p_subject, v_limit, now()) returning id into v_attempt;
  return jsonb_build_object('attempt_id', v_attempt, 'time_limit_sec', v_limit, 'questions', v_qs);
end $$;

-- Answers sent more than 60 seconds after time is up are scored but earn no XP.
create or replace function submit_mock(p_attempt uuid, p_answers jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_at attempts%rowtype;
begin
  if v_uid is null then raise exception 'Please log in first'; end if;
  select * into v_at from attempts where id = p_attempt and user_id = v_uid and kind = 'mock' and finished_at is null for update;
  if not found then raise exception 'Exam not found or already submitted'; end if;
  return _score(v_uid, p_attempt, p_answers, true, now() <= v_at.started_at + make_interval(secs => v_at.time_limit_sec + 60));
end $$;

-- ---------- CSV bulk import (admin only) ----------
create or replace function admin_import_questions(p_rows jsonb, p_file text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r jsonb; v_subject uuid; v_topic uuid; v_q uuid; v_level text; v_term int; v_body text;
  n int := 0; skipped int := 0;
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    v_level := upper(trim(r->>'class_level'));
    v_term := coalesce(nullif(trim(r->>'term'), '')::int, 1);
    v_body := trim(r->>'question');

    insert into subjects (name) values (trim(r->>'subject')) on conflict (name) do nothing;
    select id into v_subject from subjects where name = trim(r->>'subject');

    select id into v_topic from topics
      where subject_id = v_subject and class_level = v_level and term = v_term and lower(title) = lower(trim(r->>'topic'));
    if v_topic is null then
      insert into topics (subject_id, class_level, term, title) values (v_subject, v_level, v_term, trim(r->>'topic')) returning id into v_topic;
    end if;

    if exists (select 1 from questions where topic_id = v_topic and body = v_body) then skipped := skipped + 1; continue; end if;

    insert into questions (topic_id, body, options, status, created_by) values (
      v_topic, v_body,
      jsonb_build_array(
        jsonb_build_object('id','a','text', trim(r->>'option_a')), jsonb_build_object('id','b','text', trim(r->>'option_b')),
        jsonb_build_object('id','c','text', trim(r->>'option_c')), jsonb_build_object('id','d','text', trim(r->>'option_d'))),
      coalesce(nullif(lower(trim(r->>'status')), ''), 'draft'), auth.uid()) returning id into v_q;
    insert into question_answers (question_id, correct_id, explanation)
      values (v_q, lower(trim(r->>'correct')), nullif(trim(r->>'explanation'), ''));
    n := n + 1;
  end loop;
  insert into import_batches (uploaded_by, file_name, row_count) values (auth.uid(), p_file, n);
  return jsonb_build_object('inserted', n, 'skipped', skipped);
end $$;

grant execute on function start_mock, submit_mock, admin_import_questions to authenticated;
