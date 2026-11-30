-- Batch 5A: True/False and Multiple Select question types.
-- Apply after 012_study_tools.sql.

alter table questions add column if not exists question_type text not null default 'single';
alter table questions drop constraint if exists questions_question_type_check;
alter table questions add constraint questions_question_type_check check (question_type in ('single','true_false','multiple_select'));

-- Existing rows remain ordinary single-answer questions.
update questions set question_type = 'single' where question_type is null;

-- Deliver type metadata but never the answer key.
drop function if exists get_quiz(uuid, int);
create function get_quiz(p_topic uuid, p_count int default 10)
returns table (id uuid, body text, image_url text, image_alt text, options jsonb, question_type text)
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Please log in first'; end if;
  if not is_student() then raise exception 'Student accounts only'; end if;
  return query select q.id, q.body, q.image_url, q.image_alt, q.options, q.question_type
    from questions q where q.topic_id = p_topic and q.status = 'published'
    order by random() limit least(p_count, 30);
end $$;

create or replace function start_mock(p_subject uuid, p_level text, p_count int default 20) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_attempt uuid; v_qs jsonb; v_limit int;
begin
  if v_uid is null then raise exception 'Please log in first'; end if;
  if not is_student() then raise exception 'Student accounts only'; end if;
  select jsonb_agg(jsonb_build_object(
    'id', x.id, 'body', x.body, 'image_url', x.image_url, 'image_alt', x.image_alt,
    'options', x.options, 'question_type', x.question_type
  )) into v_qs
  from (select q.id, q.body, q.image_url, q.image_alt, q.options, q.question_type
        from questions q join topics t on t.id = q.topic_id
        where t.subject_id = p_subject and t.class_level = p_level and q.status = 'published'
        order by random() limit least(greatest(p_count, 5), 50)) x;
  if v_qs is null then raise exception 'There are no published questions for this mock exam yet'; end if;
  v_limit := jsonb_array_length(v_qs) * 60;
  insert into attempts (user_id, kind, subject_id, time_limit_sec, started_at)
    values (v_uid, 'mock', p_subject, v_limit, now()) returning id into v_attempt;
  return jsonb_build_object('attempt_id', v_attempt, 'time_limit_sec', v_limit, 'questions', v_qs);
end $$;

create or replace function review_queue() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_reviewer() then raise exception 'Reviewers only'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', q.id, 'body', q.body, 'options', q.options, 'question_type', q.question_type,
      'image_url', q.image_url, 'image_alt', q.image_alt,
      'correct_id', qa.correct_id, 'explanation', qa.explanation,
      'subject', s.name, 'class_level', t.class_level, 'topic', t.title,
      'creator', coalesce(p.display_name, 'Unknown'), 'is_mine', q.created_by = auth.uid(),
      'submitted_at', q.submitted_at, 'previous_note', q.review_note) order by q.submitted_at)
    from questions q
    join topics t on t.id = q.topic_id join subjects s on s.id = t.subject_id
    left join question_answers qa on qa.question_id = q.id
    left join profiles p on p.id = q.created_by
    where q.status = 'pending'), '[]'::jsonb);
end $$;

revoke execute on function get_quiz(uuid,int), start_mock(uuid,text,int) from public, anon;
grant execute on function get_quiz(uuid,int), start_mock(uuid,text,int) to authenticated;