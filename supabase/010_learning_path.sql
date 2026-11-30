-- Batch 2: topic mastery and a personalised learning path.
-- Apply after 009_learning_mode.sql.

create or replace function my_learning_path()
returns table (
  subject_id uuid, subject_name text, topic_id uuid, topic_title text,
  term int, sort_order int, total_questions int, mastered_questions int,
  mastery int, latest_mistakes int, attempts int, last_practised timestamptz
)
language sql security definer stable set search_path = public as $$
  with me as (
    select class_level from profiles where id = auth.uid() and role = 'student'
  ), question_counts as (
    select t.id as topic_id,
      count(q.id)::int as total_questions,
      count(q.id) filter (where qp.times_correct > 0)::int as mastered_questions
    from topics t
    join me on me.class_level = t.class_level
    left join questions q on q.topic_id = t.id and q.status = 'published'
    left join question_progress qp on qp.question_id = q.id and qp.user_id = auth.uid()
    group by t.id
  ), attempt_counts as (
    select a.topic_id, count(*)::int as attempts, max(a.submitted_at) as last_practised
    from attempts a where a.user_id = auth.uid() and a.topic_id is not null
    group by a.topic_id
  ), latest_answers as (
    select distinct on (aa.question_id) aa.question_id, aa.is_correct
    from attempt_answers aa
    join attempts a on a.id = aa.attempt_id
    where a.user_id = auth.uid()
    order by aa.question_id, a.submitted_at desc
  ), mistake_counts as (
    select q.topic_id, count(*) filter (where la.is_correct = false)::int as latest_mistakes
    from latest_answers la join questions q on q.id = la.question_id
    group by q.topic_id
  )
  select s.id, s.name, t.id, t.title, t.term, t.sort_order,
    qc.total_questions, qc.mastered_questions,
    case when qc.total_questions = 0 then 0 else round(qc.mastered_questions * 100.0 / qc.total_questions)::int end,
    coalesce(mc.latest_mistakes, 0), coalesce(ac.attempts, 0), ac.last_practised
  from topics t
  join me on me.class_level = t.class_level
  join subjects s on s.id = t.subject_id
  join question_counts qc on qc.topic_id = t.id
  left join attempt_counts ac on ac.topic_id = t.id
  left join mistake_counts mc on mc.topic_id = t.id
  where qc.total_questions > 0
  order by s.name, t.term, t.sort_order, t.title
$$;

revoke all on function my_learning_path() from public, anon;
grant execute on function my_learning_path() to authenticated;