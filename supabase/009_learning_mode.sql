-- Batch 1 learning tools: per-question practice feedback and personal mistake review.
-- Apply after 008_topic_learning_intro.sql.

create or replace function check_practice_answer(p_question uuid, p_selected text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_correct text;
  v_explanation text;
begin
  if auth.uid() is null then raise exception 'Please log in first'; end if;
  if not exists (select 1 from profiles where id = auth.uid() and role = 'student') then
    raise exception 'Only students can take quizzes';
  end if;

  select qa.correct_id, qa.explanation
    into v_correct, v_explanation
  from questions q
  join question_answers qa on qa.question_id = q.id
  where q.id = p_question and q.status = 'published';

  if v_correct is null then raise exception 'Question is not available'; end if;
  if p_selected is null or not exists (
    select 1 from questions q, jsonb_array_elements(q.options) o
    where q.id = p_question and o->>'id' = p_selected
  ) then raise exception 'Choose a valid answer'; end if;

  return jsonb_build_object(
    'is_correct', p_selected = v_correct,
    'correct_id', v_correct,
    'explanation', v_explanation
  );
end $$;

create or replace function my_mistake_review(p_limit int default 50)
returns table (
  question_id uuid, topic_id uuid, topic_title text, subject_name text,
  body text, image_url text, image_alt text, options jsonb,
  selected_id text, correct_id text, explanation text, missed_at timestamptz
)
language sql security definer stable set search_path = public as $$
  with latest as (
    select distinct on (aa.question_id)
      aa.question_id, aa.selected_id, aa.is_correct, a.submitted_at
    from attempt_answers aa
    join attempts a on a.id = aa.attempt_id
    where a.user_id = auth.uid()
    order by aa.question_id, a.submitted_at desc
  )
  select q.id, q.topic_id, t.title, s.name, q.body, q.image_url, q.image_alt,
    q.options, l.selected_id, qa.correct_id, qa.explanation, l.submitted_at
  from latest l
  join questions q on q.id = l.question_id and q.status = 'published'
  join question_answers qa on qa.question_id = q.id
  join topics t on t.id = q.topic_id
  join subjects s on s.id = t.subject_id
  where l.is_correct = false
  order by l.submitted_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 100)
$$;

revoke all on function check_practice_answer(uuid, text) from public, anon;
revoke all on function my_mistake_review(int) from public, anon;
grant execute on function check_practice_answer(uuid, text), my_mistake_review(int) to authenticated;