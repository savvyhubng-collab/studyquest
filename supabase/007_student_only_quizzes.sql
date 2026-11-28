-- 007_student_only_quizzes.sql
-- Staff manage content; only student profiles may take quizzes or appear in rankings.

create or replace function is_student() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from profiles where id = auth.uid() and role = 'student')
$$;
revoke execute on function is_student() from public, anon, authenticated;

drop function if exists get_quiz(uuid, int);
create function get_quiz(p_topic uuid, p_count int default 10)
returns table (id uuid, body text, image_url text, image_alt text, options jsonb)
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Please log in first'; end if;
  if not is_student() then raise exception 'Student accounts only'; end if;
  return query select q.id, q.body, q.image_url, q.image_alt, q.options
    from questions q where q.topic_id = p_topic and q.status = 'published'
    order by random() limit least(p_count, 30);
end $$;

create or replace function submit_attempt(p_topic uuid, p_answers jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_attempt uuid;
begin
  if v_uid is null then raise exception 'Please log in first'; end if;
  if not is_student() then raise exception 'Student accounts only'; end if;
  insert into attempts (user_id, topic_id) values (v_uid, p_topic) returning id into v_attempt;
  -- Practice builds mastery and streaks but awards no XP.
  return _score(v_uid, v_attempt, p_answers, false, false);
end $$;

create or replace function start_mock(p_subject uuid, p_level text, p_count int default 20) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_attempt uuid; v_qs jsonb; v_limit int;
begin
  if v_uid is null then raise exception 'Please log in first'; end if;
  if not is_student() then raise exception 'Student accounts only'; end if;
  select jsonb_agg(jsonb_build_object('id', x.id, 'body', x.body, 'image_url', x.image_url, 'image_alt', x.image_alt, 'options', x.options)) into v_qs
  from (select q.id, q.body, q.image_url, q.image_alt, q.options from questions q join topics t on t.id = q.topic_id
        where t.subject_id = p_subject and t.class_level = p_level and q.status = 'published'
        order by random() limit least(greatest(p_count, 5), 50)) x;
  if v_qs is null then raise exception 'There are no published questions for this mock exam yet'; end if;
  v_limit := jsonb_array_length(v_qs) * 60;
  insert into attempts (user_id, kind, subject_id, time_limit_sec, started_at) values (v_uid, 'mock', p_subject, v_limit, now()) returning id into v_attempt;
  return jsonb_build_object('attempt_id', v_attempt, 'time_limit_sec', v_limit, 'questions', v_qs);
end $$;

create or replace function submit_mock(p_attempt uuid, p_answers jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_at attempts%rowtype;
begin
  if v_uid is null then raise exception 'Please log in first'; end if;
  if not is_student() then raise exception 'Student accounts only'; end if;
  select * into v_at from attempts where id = p_attempt and user_id = v_uid and kind = 'mock' and finished_at is null for update;
  if not found then raise exception 'Exam not found or already submitted'; end if;
  return _score(v_uid, p_attempt, p_answers, true, now() <= v_at.started_at + make_interval(secs => v_at.time_limit_sec + 60));
end $$;

create or replace function _badge_metrics(p_uid uuid, p_subject uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_xp int := 0; v_streak int := 0; v_level text; v_mastery int; v_rank int;
begin
  select total_xp, current_streak into v_xp, v_streak from user_stats where user_id = p_uid;
  select class_level into v_level from profiles where id = p_uid;
  if p_subject is not null then select m.pct into v_mastery from _mastery(p_uid, p_subject, v_level) m where m.total >= 20;
  else select max(m.pct) into v_mastery from subjects s cross join lateral _mastery(p_uid, s.id, v_level) m where m.total >= 20; end if;
  v_rank := case when coalesce(v_xp, 0) > 0 then 1 + (select count(*) from user_stats us join profiles p on p.id = us.user_id where p.role = 'student' and us.total_xp > v_xp) else 1000000 end;
  return jsonb_build_object('quizzes',(select count(*) from attempts where user_id=p_uid and finished_at is not null),'correct',(select count(*) from attempt_answers aa join attempts a on a.id=aa.attempt_id where a.user_id=p_uid and aa.is_correct),'streak',coalesce(v_streak,0),'level',coalesce(v_xp,0)/1000+1,'perfect',(select count(*) from attempts where user_id=p_uid and finished_at is not null and total>=10 and score=total),'mocks',(select count(*) from attempts where user_id=p_uid and kind='mock' and finished_at is not null),'mock70',(select count(*) from attempts where user_id=p_uid and kind='mock' and finished_at is not null and total>0 and score*10>=total*7),'mastery',coalesce(v_mastery,0),'rank',v_rank);
end $$;

drop view if exists leaderboard_students;
drop view if exists leaderboard_schools;
create view leaderboard_students as select p.display_name,p.avatar,s.name as school,us.total_xp from user_stats us join profiles p on p.id=us.user_id left join schools s on s.id=p.school_id where p.role='student' and us.total_xp>0 order by us.total_xp desc limit 100;
create view leaderboard_schools as select s.name as school,s.state,sum(us.total_xp)::int as total_xp,count(*)::int as students from user_stats us join profiles p on p.id=us.user_id join schools s on s.id=p.school_id where p.role='student' and us.total_xp>0 group by s.id order by sum(us.total_xp) desc limit 100;
grant select on leaderboard_students, leaderboard_schools to authenticated;
revoke execute on function get_quiz(uuid,int),submit_attempt(uuid,jsonb),start_mock(uuid,text,int),submit_mock(uuid,jsonb) from public,anon;
grant execute on function get_quiz(uuid,int),submit_attempt(uuid,jsonb),start_mock(uuid,text,int),submit_mock(uuid,jsonb) to authenticated;

create or replace function my_dashboard() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_level text; v_xp int; v_rank int;
        v_subjects jsonb; v_activity jsonb; v_top jsonb; v_next jsonb;
begin
  if v_uid is null then raise exception 'Please log in first'; end if;
  select class_level into v_level from profiles where id = v_uid;
  select coalesce(total_xp, 0) into v_xp from user_stats where user_id = v_uid;
  v_rank := case when v_xp > 0 then 1 + (select count(*) from user_stats us join profiles p on p.id = us.user_id where p.role = 'student' and us.total_xp > v_xp) end;

  select coalesce(jsonb_agg(to_jsonb(x) order by x.name), '[]'::jsonb) into v_subjects from (
    select s.id, s.name, m.pct as mastery, m.total as questions
    from subjects s cross join lateral _mastery(v_uid, s.id, v_level) m
    where exists (select 1 from topics t where t.subject_id = s.id and t.class_level = v_level)
  ) x;

  select coalesce(jsonb_agg(to_jsonb(y) order by y.created_at desc), '[]'::jsonb) into v_activity from (
    select kind, title, xp, created_at from activity_log where user_id = v_uid order by created_at desc limit 5
  ) y;

  select coalesce(jsonb_agg(to_jsonb(r) order by r.pos), '[]'::jsonb) into v_top from (
    select * from (
      select (p.id = v_uid) as is_me, p.display_name, p.avatar, us.total_xp,
             row_number() over (order by us.total_xp desc, p.created_at) as pos
      from user_stats us join profiles p on p.id = us.user_id where p.role = 'student' and us.total_xp > 0
    ) z where z.pos <= 3 or z.is_me
  ) r;

  -- "Continue your quest": the topic at the student's level with the lowest mastery
  select jsonb_build_object('id', t.id, 'title', t.title, 'subject', s.name) into v_next
  from topics t join subjects s on s.id = t.subject_id
  where t.class_level = v_level and exists (select 1 from questions q where q.topic_id = t.id and q.status = 'published')
  order by (select coalesce(count(*) filter (where qp.times_correct > 0)::numeric / nullif(count(*), 0), 0)
            from questions q left join question_progress qp on qp.question_id = q.id and qp.user_id = v_uid
            where q.topic_id = t.id and q.status = 'published') asc, t.term, t.sort_order
  limit 1;

  return jsonb_build_object('rank', v_rank, 'subjects', v_subjects, 'activity', v_activity, 'top', v_top, 'next_topic', v_next);
end $$;
