-- Batch 5C: Matching questions and passage-based question groups.
-- Apply after 014_text_numeric_questions.sql.

alter table questions add column if not exists match_choices jsonb not null default '[]'::jsonb;
alter table questions add column if not exists passage_text text;
alter table questions add column if not exists passage_group text;

alter table questions drop constraint if exists questions_question_type_check;
alter table questions add constraint questions_question_type_check
  check (question_type in ('single','true_false','multiple_select','fill_blank','numeric','matching'));

drop function if exists get_quiz(uuid, int);
create function get_quiz(p_topic uuid, p_count int default 10)
returns table (
  id uuid, body text, image_url text, image_alt text, options jsonb, question_type text,
  match_choices jsonb, passage_text text, passage_group text
)
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Please log in first'; end if;
  if not is_student() then raise exception 'Student accounts only'; end if;
  return query
    select q.id, q.body, q.image_url, q.image_alt, q.options, q.question_type,
      q.match_choices, q.passage_text, q.passage_group
    from questions q
    where q.topic_id = p_topic and q.status = 'published'
    order by q.passage_group nulls last, random()
    limit least(p_count, 30);
end $$;

create or replace function start_mock(p_subject uuid, p_level text, p_count int default 20) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_attempt uuid; v_qs jsonb; v_limit int;
begin
  if v_uid is null then raise exception 'Please log in first'; end if;
  if not is_student() then raise exception 'Student accounts only'; end if;
  select jsonb_agg(jsonb_build_object(
    'id', x.id, 'body', x.body, 'image_url', x.image_url, 'image_alt', x.image_alt,
    'options', x.options, 'question_type', x.question_type, 'match_choices', x.match_choices,
    'passage_text', x.passage_text, 'passage_group', x.passage_group
  )) into v_qs
  from (
    select q.id, q.body, q.image_url, q.image_alt, q.options, q.question_type,
      q.match_choices, q.passage_text, q.passage_group
    from questions q join topics t on t.id = q.topic_id
    where t.subject_id = p_subject and t.class_level = p_level and q.status = 'published'
    order by random() limit least(greatest(p_count, 5), 50)
  ) x;
  if v_qs is null then raise exception 'There are no published questions for this mock exam yet'; end if;
  v_limit := jsonb_array_length(v_qs) * 60;
  insert into attempts (user_id, kind, subject_id, time_limit_sec, started_at)
    values (v_uid, 'mock', p_subject, v_limit, now()) returning id into v_attempt;
  return jsonb_build_object('attempt_id', v_attempt, 'time_limit_sec', v_limit, 'questions', v_qs);
end $$;
create or replace function _score(p_uid uuid, p_attempt uuid, p_answers jsonb, p_mock boolean, p_allow_xp boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  a jsonb; b badges%rowtype; v_correct text; v_expl text; v_type text; v_accepted jsonb; v_tolerance numeric; v_ok boolean; v_first boolean;
  v_score int := 0; v_total int := 0; v_xp int := 0; v_gain int; v_bonus boolean := false;
  v_day date := (now() at time zone 'Africa/Lagos')::date;
  v_today int; v_last date; v_streak int; v_old_xp int; v_new_xp int;
  v_review jsonb := '[]'::jsonb; v_new jsonb := '[]'::jsonb; v_badge_xp int := 0;
  v_metrics jsonb; v_val int; v_subject uuid; v_topic uuid; v_title text;
  c_cap constant int := 200;
begin
  if jsonb_array_length(p_answers) > 60 then raise exception 'Too many answers'; end if;

  for a in select * from jsonb_array_elements(p_answers) loop
    select qa.correct_id, qa.explanation, q.question_type, qa.acceptable_answers, qa.numeric_tolerance into v_correct, v_expl, v_type, v_accepted, v_tolerance
    from question_answers qa join questions q on q.id = qa.question_id
    where qa.question_id = (a->>'question_id')::uuid and q.status = 'published';
    if v_correct is null then continue; end if;
    if exists (select 1 from attempt_answers where attempt_id = p_attempt and question_id = (a->>'question_id')::uuid) then continue; end if;

    v_total := v_total + 1;
    v_ok := case
      when v_type = 'fill_blank' then exists (
        select 1 from jsonb_array_elements_text(
          case when jsonb_array_length(coalesce(v_accepted, '[]'::jsonb)) > 0 then v_accepted else jsonb_build_array(v_correct) end
        ) accepted
        where lower(regexp_replace(trim(accepted), '\s+', ' ', 'g')) =
              lower(regexp_replace(trim(coalesce(a->>'selected_id', '')), '\s+', ' ', 'g'))
      )
      when v_type = 'numeric' then
        coalesce(a->>'selected_id', '') ~ '^[+-]?(\d+(\.\d*)?|\.\d+)$'
        and abs((a->>'selected_id')::numeric - v_correct::numeric) <= coalesce(v_tolerance, 0)
      else (a->>'selected_id') = v_correct
    end;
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

  if p_mock and p_allow_xp and v_total > 0 and v_score * 10 >= v_total * 7 then v_xp := v_xp + 20; v_bonus := true; end if;
  if not p_allow_xp then v_xp := 0; end if;

  -- Daily cap applies to quiz/mock XP only (badge XP is never capped)
  select coalesce(sum(amount), 0) into v_today from xp_events
    where user_id = p_uid and reason <> 'badge'
      and created_at >= (date_trunc('day', now() at time zone 'Africa/Lagos')) at time zone 'Africa/Lagos';
  v_gain := greatest(0, least(v_xp, c_cap - v_today));

  select total_xp, last_active_date, current_streak into v_old_xp, v_last, v_streak from user_stats where user_id = p_uid;
  if v_last is distinct from v_day then
    v_streak := case when v_last = v_day - 1 then coalesce(v_streak, 0) + 1 else 1 end;
  end if;

  update user_stats set total_xp = total_xp + v_gain, current_streak = v_streak,
    longest_streak = greatest(longest_streak, v_streak), last_active_date = v_day
    where user_id = p_uid;
  if v_gain > 0 then insert into xp_events (user_id, amount, reason) values (p_uid, v_gain, case when p_mock then 'mock' else 'quiz' end); end if;
  update attempts set score = v_score, total = v_total, xp_earned = v_gain, finished_at = now(), submitted_at = now() where id = p_attempt;

  -- Activity entry for this attempt
  select at.topic_id, at.subject_id into v_topic, v_subject from attempts at where at.id = p_attempt;
  if v_topic is not null then select t.title, t.subject_id into v_title, v_subject from topics t where t.id = v_topic; end if;
  if v_title is null and v_subject is not null then select s.name into v_title from subjects s where s.id = v_subject; end if;
  insert into activity_log (user_id, kind, title, xp)
    values (p_uid, case when p_mock then 'mock' else 'quiz' end,
            case when p_mock then 'Mock exam: ' else 'Completed: ' end || coalesce(v_title, 'Quiz'), v_gain);

  -- Badges
  v_metrics := _badge_metrics(p_uid, v_subject);
  for b in select * from badges order by sort_order loop
    if exists (select 1 from user_badges where user_id = p_uid and badge_id = b.id) then continue; end if;
    v_val := (v_metrics->>b.metric)::int;
    if (b.metric = 'rank' and v_val <= b.target) or (b.metric <> 'rank' and v_val >= b.target) then
      insert into user_badges (user_id, badge_id) values (p_uid, b.id);
      v_badge_xp := v_badge_xp + b.xp_reward;
      v_new := v_new || jsonb_build_object('id', b.id, 'name', b.name, 'icon', b.icon, 'xp', b.xp_reward);
      insert into activity_log (user_id, kind, title, xp) values (p_uid, 'badge', 'Earned a new badge "' || b.name || '"', b.xp_reward);
    end if;
  end loop;
  if v_badge_xp > 0 then
    update user_stats set total_xp = total_xp + v_badge_xp where user_id = p_uid;
    insert into xp_events (user_id, amount, reason) values (p_uid, v_badge_xp, 'badge');
  end if;

  -- Level up (flat: 1,000 XP per level)
  select total_xp into v_new_xp from user_stats where user_id = p_uid;
  if v_new_xp / 1000 > v_old_xp / 1000 then
    insert into activity_log (user_id, kind, title, xp) values (p_uid, 'level', 'Reached Level ' || (v_new_xp / 1000 + 1), 0);
  end if;

  return jsonb_build_object('score', v_score, 'total', v_total, 'xp', v_gain, 'capped', v_gain < v_xp,
    'bonus', v_bonus, 'late', not p_allow_xp, 'streak', v_streak, 'review', v_review,
    'badge_xp', v_badge_xp, 'new_badges', v_new, 'total_xp', v_new_xp);
end $$;
create or replace function check_practice_answer(p_question uuid, p_selected text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_correct text; v_explanation text; v_type text; v_accepted jsonb; v_tolerance numeric; v_ok boolean;
begin
  if auth.uid() is null then raise exception 'Please log in first'; end if;
  if not is_student() then raise exception 'Only students can take quizzes'; end if;
  select qa.correct_id, qa.explanation, q.question_type, qa.acceptable_answers, qa.numeric_tolerance
    into v_correct, v_explanation, v_type, v_accepted, v_tolerance
  from questions q join question_answers qa on qa.question_id = q.id
  where q.id = p_question and q.status = 'published';
  if v_correct is null then raise exception 'Question is not available'; end if;
  if nullif(trim(coalesce(p_selected, '')), '') is null then raise exception 'Enter an answer'; end if;
  if v_type not in ('fill_blank','numeric','matching') and not exists (
    select 1 from questions q, jsonb_array_elements(q.options) o
    where q.id = p_question and (
      o->>'id' = p_selected or
      (v_type = 'multiple_select' and o->>'id' = any(string_to_array(p_selected, ',')))
    )
  ) then raise exception 'Choose a valid answer'; end if;
  v_ok := case
    when v_type = 'fill_blank' then exists (
      select 1 from jsonb_array_elements_text(
        case when jsonb_array_length(coalesce(v_accepted, '[]'::jsonb)) > 0 then v_accepted else jsonb_build_array(v_correct) end
      ) accepted
      where lower(regexp_replace(trim(accepted), '\s+', ' ', 'g')) =
            lower(regexp_replace(trim(p_selected), '\s+', ' ', 'g'))
    )
    when v_type = 'numeric' then
      p_selected ~ '^[+-]?(\d+(\.\d*)?|\.\d+)$'
      and abs(p_selected::numeric - v_correct::numeric) <= coalesce(v_tolerance, 0)
    else p_selected = v_correct
  end;
  return jsonb_build_object('is_correct', v_ok, 'correct_id', v_correct, 'explanation', v_explanation);
end $$;

create or replace function review_queue() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_reviewer() then raise exception 'Reviewers only'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', q.id, 'body', q.body, 'options', q.options, 'question_type', q.question_type,
      'match_choices', q.match_choices, 'passage_text', q.passage_text, 'passage_group', q.passage_group,
      'image_url', q.image_url, 'image_alt', q.image_alt, 'correct_id', qa.correct_id,
      'acceptable_answers', qa.acceptable_answers, 'numeric_tolerance', qa.numeric_tolerance,
      'explanation', qa.explanation, 'subject', s.name, 'class_level', t.class_level, 'topic', t.title,
      'creator', coalesce(p.display_name, 'Unknown'), 'is_mine', q.created_by = auth.uid(),
      'submitted_at', q.submitted_at, 'previous_note', q.review_note) order by q.submitted_at)
    from questions q join topics t on t.id = q.topic_id join subjects s on s.id = t.subject_id
    left join question_answers qa on qa.question_id = q.id left join profiles p on p.id = q.created_by
    where q.status = 'pending'), '[]'::jsonb);
end $$;

revoke execute on function get_quiz(uuid,int), start_mock(uuid,text,int), check_practice_answer(uuid,text) from public, anon;
grant execute on function get_quiz(uuid,int), start_mock(uuid,text,int), check_practice_answer(uuid,text) to authenticated;