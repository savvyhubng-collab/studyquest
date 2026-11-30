-- Batch 6: learner exam-readiness and subject performance insights.
-- Apply after 015_matching_passages.sql.

create or replace function my_exam_readiness()
returns table (
  subject_id uuid, subject_name text, readiness int, accuracy int, mock_accuracy int,
  mastery int, coverage int, answered int, topics_started int, topic_count int,
  topics jsonb, trend jsonb
)
language sql security definer stable set search_path = public as $$
with me as (
  select class_level from profiles where id = auth.uid() and role = 'student'
), available as (
  select s.id subject_id, s.name subject_name, t.id topic_id, t.title topic_title,
    count(q.id)::int published_questions
  from me join topics t on t.class_level = me.class_level
  join subjects s on s.id = t.subject_id
  join questions q on q.topic_id = t.id and q.status = 'published'
  group by s.id, s.name, t.id, t.title
), answer_stats as (
  select t.id topic_id, count(*)::int answered,
    count(*) filter (where aa.is_correct)::int correct, max(a.submitted_at) last_practised
  from attempt_answers aa join attempts a on a.id = aa.attempt_id and a.user_id = auth.uid()
  join questions q on q.id = aa.question_id join topics t on t.id = q.topic_id
  group by t.id
), mastered as (
  select t.id topic_id, count(*) filter (where qp.times_correct > 0)::int mastered_questions
  from question_progress qp join questions q on q.id = qp.question_id and q.status = 'published'
  join topics t on t.id = q.topic_id where qp.user_id = auth.uid() group by t.id
), latest as (
  select distinct on (aa.question_id) q.topic_id, aa.is_correct
  from attempt_answers aa join attempts a on a.id = aa.attempt_id and a.user_id = auth.uid()
  join questions q on q.id = aa.question_id
  order by aa.question_id, a.submitted_at desc
), mistakes as (
  select topic_id, count(*) filter (where not is_correct)::int unresolved from latest group by topic_id
), topic_rows as (
  select av.*, coalesce(ast.answered,0) answered, coalesce(ast.correct,0) correct,
    case when coalesce(ast.answered,0)=0 then 0 else round(ast.correct*100.0/ast.answered)::int end accuracy,
    coalesce(m.mastered_questions,0) mastered_questions, coalesce(ms.unresolved,0) unresolved_mistakes,
    ast.last_practised
  from available av left join answer_stats ast using(topic_id)
  left join mastered m using(topic_id) left join mistakes ms using(topic_id)
), grouped as (
  select tr.subject_id, tr.subject_name, sum(tr.published_questions)::int published_questions,
    sum(tr.mastered_questions)::int mastered_questions, sum(tr.answered)::int answered,
    sum(tr.correct)::int correct, count(*) filter(where tr.answered>0)::int topics_started,
    count(*)::int topic_count,
    jsonb_agg(jsonb_build_object(
      'id',tr.topic_id,'title',tr.topic_title,'accuracy',tr.accuracy,'answered',tr.answered,
      'mastery',case when tr.published_questions=0 then 0 else round(tr.mastered_questions*100.0/tr.published_questions)::int end,
      'unresolved_mistakes',tr.unresolved_mistakes,'last_practised',tr.last_practised
    ) order by tr.unresolved_mistakes desc, tr.accuracy, tr.topic_title) topics
  from topic_rows tr group by tr.subject_id,tr.subject_name
), mocks as (
  select a.subject_id, sum(a.score)::int correct, sum(a.total)::int total
  from attempts a where a.user_id=auth.uid() and a.kind='mock' and a.finished_at is not null and a.total>0
  group by a.subject_id
), scored as (
  select g.*,
    case when g.answered=0 then 0 else round(g.correct*100.0/g.answered)::int end accuracy,
    case when g.published_questions=0 then 0 else round(g.mastered_questions*100.0/g.published_questions)::int end mastery,
    case when g.published_questions=0 then 0 else round(least(g.answered,g.published_questions)*100.0/g.published_questions)::int end coverage,
    case when coalesce(m.total,0)=0 then null else round(m.correct*100.0/m.total)::int end mock_accuracy
  from grouped g left join mocks m using(subject_id)
)
select s.subject_id,s.subject_name,
  round(coalesce(s.mock_accuracy,s.accuracy)*.50+s.mastery*.35+s.coverage*.15)::int readiness,
  s.accuracy,s.mock_accuracy,s.mastery,s.coverage,s.answered,s.topics_started,s.topic_count,s.topics,
  coalesce((select jsonb_agg(jsonb_build_object(
      'score',r.score,'total',r.total,'percent',round(r.score*100.0/r.total)::int,
      'kind',r.kind,'date',r.submitted_at) order by r.submitted_at)
    from (select a.score,a.total,a.kind,a.submitted_at
      from attempts a left join topics t on t.id=a.topic_id
      where a.user_id=auth.uid() and a.finished_at is not null and a.total>0
        and coalesce(a.subject_id,t.subject_id)=s.subject_id
      order by a.submitted_at desc limit 8) r),'[]'::jsonb) trend
from scored s order by s.subject_name
$$;

revoke all on function my_exam_readiness() from public, anon;
grant execute on function my_exam_readiness() to authenticated;