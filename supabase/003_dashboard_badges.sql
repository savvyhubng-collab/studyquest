-- 003: dashboard data, badges, activity log, profile editing, flat 1,000 XP levels.
-- Run AFTER schema.sql and 002_import_and_mocks.sql. Safe to re-run.

alter table profiles add column if not exists avatar text not null default 'a1';

-- ---------- Activity log ----------
create table if not exists activity_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references profiles on delete cascade,
  kind text not null,                       -- quiz | mock | badge | level
  title text not null, xp int not null default 0,
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists activity_user_idx on activity_log (user_id, created_at desc);
alter table activity_log enable row level security;
drop policy if exists "activity own" on activity_log;
create policy "activity own" on activity_log for select using (user_id = auth.uid());

-- ---------- Badges ----------
create table if not exists badges (
  id text primary key, name text not null, description text not null, icon text not null,
  metric text not null,                     -- quizzes | correct | streak | level | perfect | mocks | mock70 | mastery | rank
  target int not null, xp_reward int not null default 50, sort_order int not null default 0
);
create table if not exists user_badges (
  user_id uuid references profiles on delete cascade,
  badge_id text references badges,
  earned_at timestamptz not null default now(),
  primary key (user_id, badge_id)
);
alter table badges enable row level security;
alter table user_badges enable row level security;
drop policy if exists "badges read" on badges;
create policy "badges read" on badges for select using (true);
drop policy if exists "user_badges own" on user_badges;
create policy "user_badges own" on user_badges for select using (user_id = auth.uid());

insert into badges (id, name, description, icon, metric, target, xp_reward, sort_order) values
  ('first_quiz',  'First Steps',     'Finish your first quiz',                              '🚀', 'quizzes', 1,    25,  10),
  ('streak_3',    'On a Roll',       'Practise 3 days in a row',                            '🔥', 'streak',  3,    50,  20),
  ('streak_7',    'Week Warrior',    'Practise 7 days in a row',                            '📅', 'streak',  7,    100, 21),
  ('streak_30',   'Unstoppable',     'Practise 30 days in a row',                           '⚡', 'streak',  30,   300, 22),
  ('correct_50',  'Quiz Master',     'Answer 50 questions correctly',                       '⭐', 'correct', 50,   50,  30),
  ('correct_250', 'Brainiac',        'Answer 250 questions correctly',                      '🧠', 'correct', 250,  100, 31),
  ('correct_1000','Genius',          'Answer 1,000 questions correctly',                    '🎓', 'correct', 1000, 300, 32),
  ('perfect_10',  'Perfect Score',   'Get every question right in a quiz of 10 or more',    '💯', 'perfect', 1,    75,  40),
  ('first_mock',  'Exam Ready',      'Finish your first timed mock exam',                   '📝', 'mocks',   1,    50,  50),
  ('mock_70',     'Exam Ace',        'Score 70% or more in a mock exam',                    '🏆', 'mock70',  1,    100, 51),
  ('mastery_80',  'Subject Master',  'Reach 80% mastery in a subject (20+ questions)',      '📚', 'mastery', 80,   150, 60),
  ('level_3',     'Rising Scholar',  'Reach Level 3',                                       '🛡️', 'level',   3,    50,  70),
  ('level_5',     'Achiever',        'Reach Level 5',                                       '🏅', 'level',   5,    100, 71),
  ('level_10',    'Professor',       'Reach Level 10',                                      '👑', 'level',   10,   300, 72),
  ('top_100',     'Top 100',         'Get into the top 100 on the leaderboard',             '🌟', 'rank',    100,  100, 80),
  ('top_10',      'Top 10',          'Get into the top 10 on the leaderboard',              '🥇', 'rank',    10,   200, 81)
on conflict (id) do update set name = excluded.name, description = excluded.description, icon = excluded.icon,
  metric = excluded.metric, target = excluded.target, xp_reward = excluded.xp_reward, sort_order = excluded.sort_order;

-- ---------- Internal helpers (not callable from the app) ----------
create or replace function _mastery(p_uid uuid, p_subject uuid, p_level text)
returns table (pct int, total int) language sql stable security definer set search_path = public as $$
  select coalesce(round(100.0 * count(*) filter (where qp.times_correct > 0) / nullif(count(*), 0)), 0)::int,
         count(*)::int
  from questions q
  join topics t on t.id = q.topic_id
  left join question_progress qp on qp.question_id = q.id and qp.user_id = p_uid
  where t.subject_id = p_subject and t.class_level = p_level and q.status = 'published'
$$;

create or replace function _badge_metrics(p_uid uuid, p_subject uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_xp int := 0; v_streak int := 0; v_level text; v_mastery int; v_rank int;
begin
  select total_xp, current_streak into v_xp, v_streak from user_stats where user_id = p_uid;
  select class_level into v_level from profiles where id = p_uid;
  if p_subject is not null then
    select m.pct into v_mastery from _mastery(p_uid, p_subject, v_level) m where m.total >= 20;
  else
    select max(m.pct) into v_mastery from subjects s cross join lateral _mastery(p_uid, s.id, v_level) m where m.total >= 20;
  end if;
  v_rank := case when coalesce(v_xp, 0) > 0 then 1 + (select count(*) from user_stats where total_xp > v_xp) else 1000000 end;
  return jsonb_build_object(
    'quizzes', (select count(*) from attempts where user_id = p_uid and finished_at is not null),
    'correct', (select count(*) from attempt_answers aa join attempts a on a.id = aa.attempt_id where a.user_id = p_uid and aa.is_correct),
    'streak',  coalesce(v_streak, 0),
    'level',   coalesce(v_xp, 0) / 1000 + 1,
    'perfect', (select count(*) from attempts where user_id = p_uid and finished_at is not null and total >= 10 and score = total),
    'mocks',   (select count(*) from attempts where user_id = p_uid and kind = 'mock' and finished_at is not null),
    'mock70',  (select count(*) from attempts where user_id = p_uid and kind = 'mock' and finished_at is not null and total > 0 and score * 10 >= total * 7),
    'mastery', coalesce(v_mastery, 0),
    'rank',    v_rank);
end $$;

-- ---------- Scoring: now also logs activity, awards badges and bonus XP ----------
create or replace function _score(p_uid uuid, p_attempt uuid, p_answers jsonb, p_mock boolean, p_allow_xp boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  a jsonb; b badges%rowtype; v_correct text; v_expl text; v_ok boolean; v_first boolean;
  v_score int := 0; v_total int := 0; v_xp int := 0; v_gain int; v_bonus boolean := false;
  v_day date := (now() at time zone 'Africa/Lagos')::date;
  v_today int; v_last date; v_streak int; v_old_xp int; v_new_xp int;
  v_review jsonb := '[]'::jsonb; v_new jsonb := '[]'::jsonb; v_badge_xp int := 0;
  v_metrics jsonb; v_val int; v_subject uuid; v_topic uuid; v_title text;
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

-- ---------- Dashboard, badges, profile ----------
create or replace function my_dashboard() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_level text; v_xp int; v_rank int;
        v_subjects jsonb; v_activity jsonb; v_top jsonb; v_next jsonb;
begin
  if v_uid is null then raise exception 'Please log in first'; end if;
  select class_level into v_level from profiles where id = v_uid;
  select coalesce(total_xp, 0) into v_xp from user_stats where user_id = v_uid;
  v_rank := case when v_xp > 0 then 1 + (select count(*) from user_stats where total_xp > v_xp) end;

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
      from user_stats us join profiles p on p.id = us.user_id where us.total_xp > 0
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

create or replace function my_badges() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_m jsonb;
begin
  if v_uid is null then raise exception 'Please log in first'; end if;
  v_m := _badge_metrics(v_uid, null);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', b.id, 'name', b.name, 'description', b.description, 'icon', b.icon, 'xp', b.xp_reward,
      'metric', b.metric, 'target', b.target, 'earned_at', ub.earned_at,
      'progress', case when b.metric = 'rank' then null else least((v_m->>b.metric)::int, b.target) end
    ) order by b.sort_order)
    from badges b left join user_badges ub on ub.badge_id = b.id and ub.user_id = v_uid
  ), '[]'::jsonb);
end $$;

create or replace function update_my_profile(p_display_name text, p_school_id uuid, p_class_level text, p_avatar text)
returns void language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_name text := trim(p_display_name);
begin
  if v_uid is null then raise exception 'Please log in first'; end if;
  if char_length(v_name) < 2 or char_length(v_name) > 20 then raise exception 'Nickname must be 2 to 20 characters'; end if;
  if p_class_level not in ('JSS1','JSS2','JSS3','SS1','SS2','SS3') then raise exception 'Invalid class level'; end if;
  if p_avatar !~ '^a[0-9]{1,2}$' then raise exception 'Invalid avatar'; end if;
  if not (exists (select 1 from schools where id = p_school_id and active)
          or exists (select 1 from profiles where id = v_uid and school_id = p_school_id)) then
    raise exception 'Choose a school from the list';
  end if;
  update profiles set display_name = v_name, school_id = p_school_id, class_level = p_class_level, avatar = p_avatar where id = v_uid;
end $$;

-- ---------- Leaderboard views (now with avatar) ----------
drop view if exists leaderboard_students;
drop view if exists leaderboard_schools;
create view leaderboard_students as
  select p.display_name, p.avatar, s.name as school, us.total_xp
  from user_stats us join profiles p on p.id = us.user_id left join schools s on s.id = p.school_id
  where us.total_xp > 0 order by us.total_xp desc limit 100;
create view leaderboard_schools as
  select s.name as school, s.state, sum(us.total_xp)::int as total_xp, count(*)::int as students
  from user_stats us join profiles p on p.id = us.user_id join schools s on s.id = p.school_id
  where us.total_xp > 0 group by s.id order by sum(us.total_xp) desc limit 100;
grant select on leaderboard_students, leaderboard_schools to authenticated;

-- ---------- Permissions ----------
revoke execute on function _score(uuid, uuid, jsonb, boolean, boolean) from public, anon, authenticated;
revoke execute on function _mastery(uuid, uuid, text) from public, anon, authenticated;
revoke execute on function _badge_metrics(uuid, uuid) from public, anon, authenticated;
revoke execute on function get_quiz(uuid, int), submit_attempt(uuid, jsonb), start_mock(uuid, text, int),
  submit_mock(uuid, jsonb), admin_import_questions(jsonb, text) from public, anon;
revoke execute on function my_dashboard(), my_badges(), update_my_profile(text, uuid, text, text) from public, anon;
grant execute on function my_dashboard(), my_badges(), update_my_profile(text, uuid, text, text) to authenticated;
