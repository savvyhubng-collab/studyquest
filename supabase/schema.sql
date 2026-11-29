-- StudyQuest schema. Run once in Supabase: SQL Editor > New query > paste > Run.

create extension if not exists pgcrypto;

-- ---------- Tables ----------
create table schools (
  id uuid primary key default gen_random_uuid(),
  name text not null, state text, lga text,
  active boolean not null default true,
  created_at timestamptz default now(),
  unique (name, lga)
);

create table profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text not null,
  school_id uuid references schools,
  class_level text not null default 'SS1',
  role text not null default 'student' check (role in ('student','reviewer','admin')),
  created_at timestamptz default now()
);

create table subjects (id uuid primary key default gen_random_uuid(), name text unique not null);

create table topics (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references subjects on delete cascade,
  class_level text not null, term int not null default 1,
  title text not null, sort_order int not null default 0,
  summary text, learning_objectives text[] not null default '{}',
  key_points text[] not null default '{}', intro_updated_at timestamptz
);

create table questions (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references topics on delete cascade,
  body text not null, image_url text,
  options jsonb not null,                       -- [{"id":"a","text":"..."}, ...]
  difficulty text default 'medium',
  status text not null default 'draft' check (status in ('draft','reviewed','published')),
  created_by uuid references profiles,
  created_at timestamptz default now()
);

-- Answers live in their own table that students can never read
create table question_answers (
  question_id uuid primary key references questions on delete cascade,
  correct_id text not null, explanation text
);

create table attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles on delete cascade,
  topic_id uuid references topics,
  score int, total int, xp_earned int,
  submitted_at timestamptz default now()
);
create table attempt_answers (
  attempt_id uuid references attempts on delete cascade,
  question_id uuid references questions on delete cascade,
  selected_id text, is_correct boolean,
  primary key (attempt_id, question_id)
);
create table question_progress (
  user_id uuid references profiles on delete cascade,
  question_id uuid references questions on delete cascade,
  times_correct int not null default 0,
  primary key (user_id, question_id)
);
create table user_stats (
  user_id uuid primary key references profiles on delete cascade,
  total_xp int not null default 0,
  current_streak int not null default 0,
  longest_streak int not null default 0,
  last_active_date date
);
create table xp_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references profiles on delete cascade,
  amount int not null, reason text, created_at timestamptz default now()
);

create index on topics (subject_id, class_level);
create index on questions (topic_id, status);
create index on attempts (user_id, submitted_at);
create index on xp_events (user_id, created_at);
create index on user_stats (total_xp desc);

-- ---------- Helpers ----------
create function is_admin() returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'admin')
$$;

create function handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, display_name, school_id, class_level)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data->>'display_name',''), 'Student'),
    nullif(new.raw_user_meta_data->>'school_id','')::uuid,
    coalesce(nullif(new.raw_user_meta_data->>'class_level',''), 'SS1')
  );
  insert into user_stats (user_id) values (new.id);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

-- ---------- Row Level Security ----------
alter table schools enable row level security;
alter table profiles enable row level security;
alter table subjects enable row level security;
alter table topics enable row level security;
alter table questions enable row level security;
alter table question_answers enable row level security;
alter table attempts enable row level security;
alter table attempt_answers enable row level security;
alter table question_progress enable row level security;
alter table user_stats enable row level security;
alter table xp_events enable row level security;

create policy "schools read"   on schools  for select using (true);
create policy "schools admin"  on schools  for all using (is_admin()) with check (is_admin());
create policy "subjects read"  on subjects for select using (true);
create policy "subjects admin" on subjects for all using (is_admin()) with check (is_admin());
create policy "topics read"    on topics   for select using (true);
create policy "topics admin"   on topics   for all using (is_admin()) with check (is_admin());

create policy "profiles own"   on profiles for select using (id = auth.uid() or is_admin());
create policy "profiles admin" on profiles for update using (is_admin()) with check (is_admin());

create policy "questions read"  on questions for select using (status = 'published' or is_admin());
create policy "questions admin" on questions for all using (is_admin()) with check (is_admin());
create policy "answers admin"   on question_answers for all using (is_admin()) with check (is_admin());

create policy "attempts own"     on attempts          for select using (user_id = auth.uid());
create policy "attempt_ans own"  on attempt_answers   for select using (exists (select 1 from attempts a where a.id = attempt_id and a.user_id = auth.uid()));
create policy "progress own"     on question_progress for select using (user_id = auth.uid());
create policy "stats own"        on user_stats        for select using (user_id = auth.uid());
create policy "xp own"           on xp_events         for select using (user_id = auth.uid());
-- No insert/update policies on the progress tables: only submit_attempt() can write to them.

-- ---------- Quiz functions ----------
create function get_quiz(p_topic uuid, p_count int default 10)
returns table (id uuid, body text, image_url text, options jsonb)
language sql security definer set search_path = public as $$
  select q.id, q.body, q.image_url, q.options
  from questions q where q.topic_id = p_topic and q.status = 'published'
  order by random() limit least(p_count, 30)
$$;

-- Scores on the server. XP rules: 10 XP first correct answer, 2 XP for repeats, 200 XP per day cap (Lagos time).
create function submit_attempt(p_topic uuid, p_answers jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  a jsonb; v_correct text; v_expl text; v_ok boolean; v_first boolean;
  v_attempt uuid; v_score int := 0; v_total int := 0; v_xp int := 0; v_gain int;
  v_day date := (now() at time zone 'Africa/Lagos')::date;
  v_today int; v_last date; v_streak int; v_review jsonb := '[]'::jsonb;
  c_cap constant int := 200;
begin
  if uid is null then raise exception 'Please log in first'; end if;
  if jsonb_array_length(p_answers) > 30 then raise exception 'Too many answers'; end if;

  insert into attempts (user_id, topic_id) values (uid, p_topic) returning id into v_attempt;

  for a in select * from jsonb_array_elements(p_answers) loop
    select qa.correct_id, qa.explanation into v_correct, v_expl
    from question_answers qa join questions q on q.id = qa.question_id
    where qa.question_id = (a->>'question_id')::uuid and q.status = 'published';
    if v_correct is null then continue; end if;
    if exists (select 1 from attempt_answers where attempt_id = v_attempt and question_id = (a->>'question_id')::uuid) then continue; end if;

    v_total := v_total + 1;
    v_ok := (a->>'selected_id') = v_correct;
    if v_ok then
      v_score := v_score + 1;
      insert into question_progress (user_id, question_id, times_correct)
        values (uid, (a->>'question_id')::uuid, 1)
        on conflict (user_id, question_id) do update set times_correct = question_progress.times_correct + 1
        returning (question_progress.times_correct = 1) into v_first;
      v_xp := v_xp + case when v_first then 10 else 2 end;
    end if;

    insert into attempt_answers (attempt_id, question_id, selected_id, is_correct)
      values (v_attempt, (a->>'question_id')::uuid, a->>'selected_id', v_ok);
    v_review := v_review || jsonb_build_object(
      'question_id', a->>'question_id', 'selected_id', a->>'selected_id',
      'correct_id', v_correct, 'is_correct', v_ok, 'explanation', v_expl);
  end loop;

  select coalesce(sum(amount), 0) into v_today from xp_events
    where user_id = uid and created_at >= (date_trunc('day', now() at time zone 'Africa/Lagos')) at time zone 'Africa/Lagos';
  v_gain := greatest(0, least(v_xp, c_cap - v_today));

  select last_active_date, current_streak into v_last, v_streak from user_stats where user_id = uid;
  if v_last is distinct from v_day then
    v_streak := case when v_last = v_day - 1 then coalesce(v_streak, 0) + 1 else 1 end;
  end if;

  update user_stats set total_xp = total_xp + v_gain, current_streak = v_streak,
    longest_streak = greatest(longest_streak, v_streak), last_active_date = v_day
    where user_id = uid;
  if v_gain > 0 then insert into xp_events (user_id, amount, reason) values (uid, v_gain, 'quiz'); end if;
  update attempts set score = v_score, total = v_total, xp_earned = v_gain where id = v_attempt;

  return jsonb_build_object('score', v_score, 'total', v_total, 'xp', v_gain,
    'capped', v_gain < v_xp, 'streak', v_streak, 'review', v_review);
end $$;

-- ---------- Leaderboards (public: nickname, school and XP only) ----------
create view leaderboard_students as
  select p.display_name, s.name as school, us.total_xp
  from user_stats us join profiles p on p.id = us.user_id left join schools s on s.id = p.school_id
  where us.total_xp > 0 order by us.total_xp desc limit 100;

create view leaderboard_schools as
  select s.name as school, s.state, sum(us.total_xp)::int as total_xp, count(*)::int as students
  from user_stats us join profiles p on p.id = us.user_id join schools s on s.id = p.school_id
  where us.total_xp > 0 group by s.id order by sum(us.total_xp) desc limit 100;

grant select on leaderboard_students, leaderboard_schools to authenticated;
grant execute on function get_quiz, submit_attempt to authenticated;

-- After creating your own account in the app, make yourself admin:
--   update profiles set role = 'admin' where id = (select id from auth.users where email = 'YOU@EXAMPLE.COM');

