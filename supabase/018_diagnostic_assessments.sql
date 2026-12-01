-- Batch 7: initial diagnostics, periodic reassessment and readiness integration.
-- Apply after 017_complete_question_types.sql.

create table if not exists diagnostic_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles on delete cascade,
  kind text not null check (kind in ('initial','reassessment')),
  question_ids uuid[] not null default '{}',
  results jsonb not null default '[]'::jsonb,
  started_at timestamptz not null default now(),
  completed_at timestamptz
);
create table if not exists diagnostic_answers (
  run_id uuid not null references diagnostic_runs on delete cascade,
  question_id uuid not null references questions on delete cascade,
  selected_id text,
  is_correct boolean not null,
  primary key(run_id,question_id)
);
create index if not exists diagnostic_runs_user_completed_idx on diagnostic_runs(user_id,completed_at desc);
alter table diagnostic_runs enable row level security;
alter table diagnostic_answers enable row level security;
drop policy if exists diagnostic_runs_own_read on diagnostic_runs;
create policy diagnostic_runs_own_read on diagnostic_runs for select using (user_id=auth.uid());
drop policy if exists diagnostic_answers_own_read on diagnostic_answers;
create policy diagnostic_answers_own_read on diagnostic_answers for select using (exists(select 1 from diagnostic_runs r where r.id=run_id and r.user_id=auth.uid()));

create or replace function my_diagnostic_status() returns jsonb
language sql security definer stable set search_path=public as $$
  with latest as (
    select id,kind,results,completed_at from diagnostic_runs where user_id=auth.uid() and completed_at is not null order by completed_at desc limit 1
  ), active as (
    select id,started_at from diagnostic_runs where user_id=auth.uid() and completed_at is null order by started_at desc limit 1
  )
  select jsonb_build_object(
    'completed',exists(select 1 from latest),
    'last_completed',(select completed_at from latest),
    'last_kind',(select kind from latest),
    'results',coalesce((select results from latest),'[]'::jsonb),
    'due',not exists(select 1 from latest) or (select completed_at from latest) < now()-interval '90 days',
    'active_run',(select id from active)
  )
$$;

create or replace function start_diagnostic() returns jsonb
language plpgsql security definer set search_path=public as $$
declare v_uid uuid:=auth.uid(); v_level text; v_run uuid; v_kind text; v_ids uuid[]; v_questions jsonb;
begin
  if v_uid is null then raise exception 'Please log in first'; end if;
  if not is_student() then raise exception 'Student accounts only'; end if;
  select id into v_run from diagnostic_runs where user_id=v_uid and completed_at is null order by started_at desc limit 1;
  if v_run is null then
    select class_level into v_level from profiles where id=v_uid;
    v_kind:=case when exists(select 1 from diagnostic_runs where user_id=v_uid and completed_at is not null) then 'reassessment' else 'initial' end;
    select array_agg(id),jsonb_agg(jsonb_build_object('id',id,'body',body,'options',options,'image_url',image_url,'image_alt',image_alt,'subject_id',subject_id,'subject_name',subject_name,'topic_id',topic_id,'topic_title',topic_title) order by subject_name,topic_title)
      into v_ids,v_questions from (
        select * from (
          select q.id,q.body,q.options,q.image_url,q.image_alt,s.id subject_id,s.name subject_name,t.id topic_id,t.title topic_title,
            row_number() over(partition by s.id order by random()) rn
          from questions q join topics t on t.id=q.topic_id join subjects s on s.id=t.subject_id
          where q.status='published' and t.class_level=v_level and q.question_type in ('single','true_false')
        ) ranked where rn<=3 order by random() limit 30
      ) picked;
    if coalesce(cardinality(v_ids),0)<2 then raise exception 'Not enough published single-answer questions for a diagnostic yet'; end if;
    insert into diagnostic_runs(user_id,kind,question_ids) values(v_uid,v_kind,v_ids) returning id into v_run;
  else
    select jsonb_agg(jsonb_build_object('id',q.id,'body',q.body,'options',q.options,'image_url',q.image_url,'image_alt',q.image_alt,'subject_id',s.id,'subject_name',s.name,'topic_id',t.id,'topic_title',t.title) order by s.name,t.title)
      into v_questions from diagnostic_runs r cross join unnest(r.question_ids) with ordinality ids(id,pos)
      join questions q on q.id=ids.id join topics t on t.id=q.topic_id join subjects s on s.id=t.subject_id where r.id=v_run;
    select kind into v_kind from diagnostic_runs where id=v_run;
  end if;
  return jsonb_build_object('run_id',v_run,'kind',v_kind,'questions',coalesce(v_questions,'[]'::jsonb));
end $$;

create or replace function submit_diagnostic(p_run uuid,p_answers jsonb) returns jsonb
language plpgsql security definer set search_path=public as $$
declare v_uid uuid:=auth.uid(); v_ids uuid[]; a jsonb; v_correct text; v_ok boolean; v_results jsonb;
begin
  select question_ids into v_ids from diagnostic_runs where id=p_run and user_id=v_uid and completed_at is null for update;
  if v_ids is null then raise exception 'Diagnostic not found or already submitted'; end if;
  if jsonb_array_length(p_answers)>cardinality(v_ids) then raise exception 'Too many answers'; end if;
  for a in select * from jsonb_array_elements(p_answers) loop
    if not ((a->>'question_id')::uuid=any(v_ids)) then raise exception 'Question is not part of this diagnostic'; end if;
    select qa.correct_id into v_correct from question_answers qa join questions q on q.id=qa.question_id where qa.question_id=(a->>'question_id')::uuid and q.status='published';
    if v_correct is null then continue; end if;
    v_ok:=coalesce(a->>'selected_id','')=v_correct;
    insert into diagnostic_answers(run_id,question_id,selected_id,is_correct) values(p_run,(a->>'question_id')::uuid,a->>'selected_id',v_ok) on conflict do nothing;
  end loop;
  select coalesce(jsonb_agg(jsonb_build_object('subject_id',subject_id,'subject_name',subject_name,'score',correct,'total',total,'percent',round(correct*100.0/nullif(total,0))::int,'strength',case when correct*100.0/nullif(total,0)>=70 then 'strong' else 'focus' end) order by subject_name),'[]'::jsonb)
    into v_results from (
      select s.id subject_id,s.name subject_name,count(*) filter(where da.is_correct)::int correct,count(*)::int total
      from diagnostic_answers da join questions q on q.id=da.question_id join topics t on t.id=q.topic_id join subjects s on s.id=t.subject_id
      where da.run_id=p_run group by s.id,s.name
    ) x;
  update diagnostic_runs set results=v_results,completed_at=now() where id=p_run;
  insert into activity_log(user_id,kind,title,xp) values(v_uid,'diagnostic','Completed a diagnostic assessment',0);
  return jsonb_build_object('results',v_results,'answered',(select count(*) from diagnostic_answers where run_id=p_run));
end $$;

create or replace function my_exam_readiness_with_diagnostics()
returns table(subject_id uuid,subject_name text,readiness int,accuracy int,mock_accuracy int,mastery int,coverage int,answered int,topics_started int,topic_count int,topics jsonb,trend jsonb,diagnostic_accuracy int)
language sql security definer stable set search_path=public as $$
  with d as (select results from diagnostic_runs where user_id=auth.uid() and completed_at is not null order by completed_at desc limit 1)
  select r.subject_id,r.subject_name,
    case when x.percent is null then r.readiness when r.answered=0 then x.percent else round(r.readiness*.8+x.percent*.2)::int end,
    r.accuracy,r.mock_accuracy,r.mastery,r.coverage,r.answered,r.topics_started,r.topic_count,r.topics,r.trend,x.percent
  from my_exam_readiness() r left join d on true left join lateral (
    select (item->>'percent')::int percent from jsonb_array_elements(d.results) item where item->>'subject_id'=r.subject_id::text
  ) x on true order by r.subject_name
$$;

revoke all on function my_diagnostic_status(),start_diagnostic(),submit_diagnostic(uuid,jsonb),my_exam_readiness_with_diagnostics() from public,anon;
grant execute on function my_diagnostic_status(),start_diagnostic(),submit_diagnostic(uuid,jsonb),my_exam_readiness_with_diagnostics() to authenticated;
