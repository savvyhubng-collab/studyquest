-- Batch 3: computed spaced repetition and daily progress.
-- Apply after 010_learning_path.sql.

create or replace function my_daily_reviews(p_limit int default 30)
returns table (
  question_id uuid, topic_id uuid, topic_title text, subject_name text,
  body text, review_stage int, due_at timestamptz, last_correct boolean
)
language sql security definer stable set search_path = public as $$
  with latest as (
    select distinct on (aa.question_id)
      aa.question_id, aa.is_correct, a.submitted_at,
      coalesce(qp.times_correct, 0) as times_correct
    from attempt_answers aa
    join attempts a on a.id = aa.attempt_id
    left join question_progress qp on qp.user_id = a.user_id and qp.question_id = aa.question_id
    where a.user_id = auth.uid()
    order by aa.question_id, a.submitted_at desc
  ), scheduled as (
    select l.*,
      case
        when not l.is_correct then l.submitted_at
        when l.times_correct <= 1 then l.submitted_at + interval '1 day'
        when l.times_correct = 2 then l.submitted_at + interval '3 days'
        when l.times_correct = 3 then l.submitted_at + interval '7 days'
        else l.submitted_at + interval '14 days'
      end as due_at
    from latest l
  )
  select q.id, q.topic_id, t.title, s.name, q.body,
    least(sc.times_correct, 4)::int, sc.due_at, sc.is_correct
  from scheduled sc
  join questions q on q.id = sc.question_id and q.status = 'published'
  join topics t on t.id = q.topic_id
  join subjects s on s.id = t.subject_id
  where sc.due_at <= now()
  order by sc.due_at, s.name, t.title
  limit least(greatest(coalesce(p_limit, 30), 1), 100)
$$;

create or replace function my_daily_progress()
returns jsonb
language sql security definer stable set search_path = public as $$
  with today as (
    select aa.is_correct
    from attempt_answers aa
    join attempts a on a.id = aa.attempt_id
    where a.user_id = auth.uid()
      and a.submitted_at >= (date_trunc('day', now() at time zone 'Africa/Lagos')) at time zone 'Africa/Lagos'
  ), due as (
    select count(*)::int as count from my_daily_reviews(100)
  )
  select jsonb_build_object(
    'answered', (select count(*) from today),
    'correct', (select count(*) filter (where is_correct) from today),
    'due', (select count from due)
  )
$$;

revoke all on function my_daily_reviews(int), my_daily_progress() from public, anon;
grant execute on function my_daily_reviews(int), my_daily_progress() to authenticated;