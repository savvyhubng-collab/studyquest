-- Batch 8: quests, subject achievements, streak protection and unlockable rewards.
-- Apply after 018_diagnostic_assessments.sql.

alter table profiles add column if not exists avatar_accessory text;
create table if not exists user_reward_wallets(user_id uuid primary key references profiles on delete cascade,streak_tokens int not null default 1 check(streak_tokens>=0),updated_at timestamptz not null default now());
create table if not exists quest_claims(user_id uuid references profiles on delete cascade,quest_id text not null,period_start date not null,reward_type text not null,reward_value text,claimed_at timestamptz not null default now(),primary key(user_id,quest_id,period_start));
create table if not exists user_unlocks(user_id uuid references profiles on delete cascade,kind text not null check(kind in('theme','accessory','achievement')),item_id text not null,unlocked_at timestamptz not null default now(),primary key(user_id,kind,item_id));
alter table user_reward_wallets enable row level security;alter table quest_claims enable row level security;alter table user_unlocks enable row level security;
drop policy if exists reward_wallet_own on user_reward_wallets;create policy reward_wallet_own on user_reward_wallets for select using(user_id=auth.uid());
drop policy if exists quest_claims_own on quest_claims;create policy quest_claims_own on quest_claims for select using(user_id=auth.uid());
drop policy if exists unlocks_own on user_unlocks;create policy unlocks_own on user_unlocks for select using(user_id=auth.uid());

create or replace function _protect_streak() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if old.last_active_date is not null and new.last_active_date=old.last_active_date+2 and new.current_streak=1 and old.current_streak>0 then
    insert into user_reward_wallets(user_id) values(old.user_id) on conflict do nothing;
    update user_reward_wallets set streak_tokens=streak_tokens-1,updated_at=now() where user_id=old.user_id and streak_tokens>0;
    if found then new.current_streak:=old.current_streak+1;new.longest_streak:=greatest(new.longest_streak,new.current_streak);insert into activity_log(user_id,kind,title,xp) values(old.user_id,'reward','A streak protection token saved your streak',0);end if;
  end if;return new;
end $$;
drop trigger if exists protect_streak_before_update on user_stats;
create trigger protect_streak_before_update before update of current_streak,last_active_date on user_stats for each row execute function _protect_streak();

create or replace function _sync_subject_achievements(p_uid uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare r record;v_new jsonb:='[]'::jsonb;v_id text;
begin
  for r in select s.id,s.name,m.pct,m.total from profiles p join subjects s on true cross join lateral _mastery(p_uid,s.id,p.class_level)m where p.id=p_uid and m.total>=10 loop
    if r.pct>=50 then v_id:='subject_50_'||r.id;insert into user_unlocks values(p_uid,'achievement',v_id,now()) on conflict do nothing;if found then v_new:=v_new||jsonb_build_object('kind','achievement','item_id',v_id,'name',r.name||' Explorer');end if;end if;
    if r.pct>=80 then v_id:='subject_80_'||r.id;insert into user_unlocks values(p_uid,'achievement',v_id,now()) on conflict do nothing;if found then v_new:=v_new||jsonb_build_object('kind','achievement','item_id',v_id,'name',r.name||' Master');insert into user_unlocks values(p_uid,'accessory','crown',now()) on conflict do nothing;insert into user_unlocks values(p_uid,'theme','underwater',now()) on conflict do nothing;end if;end if;
  end loop;return v_new;
end $$;

create or replace function my_gamification() returns jsonb language plpgsql security definer set search_path=public as $$
declare u uuid:=auth.uid();d date:=(now() at time zone 'Africa/Lagos')::date;w date:=date_trunc('week',now() at time zone 'Africa/Lagos')::date;v_day_start timestamptz;v_week_start timestamptz;v_new jsonb;v_daily int;v_correct int;v_weekly int;v_week_correct int;v_subjects jsonb;
begin
  if u is null or not is_student() then raise exception 'Student accounts only';end if;
  v_day_start:=d::timestamp at time zone 'Africa/Lagos';v_week_start:=w::timestamp at time zone 'Africa/Lagos';
  insert into user_reward_wallets(user_id) values(u) on conflict do nothing;insert into user_unlocks values(u,'theme','adventure',now()),(u,'theme','nature',now()),(u,'accessory','none',now()) on conflict do nothing;
  v_new:=_sync_subject_achievements(u);
  select coalesce(sum(total),0)::int,coalesce(sum(score),0)::int into v_daily,v_correct from attempts where user_id=u and finished_at is not null and submitted_at>=v_day_start and submitted_at<v_day_start+interval '1 day';
  select count(*)::int,coalesce(sum(score),0)::int into v_weekly,v_week_correct from attempts where user_id=u and finished_at is not null and submitted_at>=v_week_start and submitted_at<v_week_start+interval '7 days';
  select coalesce(jsonb_agg(jsonb_build_object('subject_id',s.id,'name',s.name,'mastery',m.pct,'total',m.total,'explorer',m.pct>=50,'master',m.pct>=80) order by s.name),'[]'::jsonb) into v_subjects from profiles p join subjects s on true cross join lateral _mastery(u,s.id,p.class_level)m where p.id=u and m.total>0;
  return jsonb_build_object('daily_start',d,'weekly_start',w,'streak_tokens',(select streak_tokens from user_reward_wallets where user_id=u),'new_unlocks',v_new,
    'quests',jsonb_build_array(
      jsonb_build_object('id','daily_questions','period','daily','title','Daily learner','description','Answer 10 questions today','progress',least(v_daily,10),'target',10,'reward','1 streak token','claimed',exists(select 1 from quest_claims where user_id=u and quest_id='daily_questions' and period_start=d)),
      jsonb_build_object('id','daily_correct','period','daily','title','Accuracy boost','description','Get 7 answers correct today','progress',least(v_correct,7),'target',7,'reward','Star avatar frame','claimed',exists(select 1 from quest_claims where user_id=u and quest_id='daily_correct' and period_start=d)),
      jsonb_build_object('id','weekly_quizzes','period','weekly','title','Weekly adventurer','description','Finish 5 quizzes this week','progress',least(v_weekly,5),'target',5,'reward','Space theme','claimed',exists(select 1 from quest_claims where user_id=u and quest_id='weekly_quizzes' and period_start=w)),
      jsonb_build_object('id','weekly_correct','period','weekly','title','Weekly scholar','description','Get 40 answers correct this week','progress',least(v_week_correct,40),'target',40,'reward','2 streak tokens','claimed',exists(select 1 from quest_claims where user_id=u and quest_id='weekly_correct' and period_start=w))),
    'unlocks',(select coalesce(jsonb_agg(jsonb_build_object('kind',kind,'item_id',item_id,'unlocked_at',unlocked_at)),'[]'::jsonb) from user_unlocks where user_id=u),'subjects',v_subjects);
end $$;

create or replace function claim_quest(p_quest text) returns jsonb language plpgsql security definer set search_path=public as $$
declare u uuid:=auth.uid();d date:=(now() at time zone 'Africa/Lagos')::date;w date:=date_trunc('week',now() at time zone 'Africa/Lagos')::date;v_start timestamptz;v_period date;v_progress int;v_target int;v_reward text;v_value text;
begin
  if u is null or not is_student() then raise exception 'Student accounts only';end if;
  if p_quest='daily_questions' then v_period:=d;v_start:=d::timestamp at time zone 'Africa/Lagos';v_target:=10;select coalesce(sum(total),0)::int into v_progress from attempts where user_id=u and finished_at is not null and submitted_at>=v_start and submitted_at<v_start+interval '1 day';v_reward:='token';v_value:='1';
  elsif p_quest='daily_correct' then v_period:=d;v_start:=d::timestamp at time zone 'Africa/Lagos';v_target:=7;select coalesce(sum(score),0)::int into v_progress from attempts where user_id=u and finished_at is not null and submitted_at>=v_start and submitted_at<v_start+interval '1 day';v_reward:='accessory';v_value:='stars';
  elsif p_quest='weekly_quizzes' then v_period:=w;v_start:=w::timestamp at time zone 'Africa/Lagos';v_target:=5;select count(*)::int into v_progress from attempts where user_id=u and finished_at is not null and submitted_at>=v_start and submitted_at<v_start+interval '7 days';v_reward:='theme';v_value:='space';
  elsif p_quest='weekly_correct' then v_period:=w;v_start:=w::timestamp at time zone 'Africa/Lagos';v_target:=40;select coalesce(sum(score),0)::int into v_progress from attempts where user_id=u and finished_at is not null and submitted_at>=v_start and submitted_at<v_start+interval '7 days';v_reward:='token';v_value:='2';else raise exception 'Unknown quest';end if;
  if v_progress<v_target then raise exception 'Quest is not complete yet';end if;
  insert into quest_claims values(u,p_quest,v_period,v_reward,v_value,now()) on conflict do nothing;if not found then raise exception 'Reward already claimed';end if;
  if v_reward='token' then insert into user_reward_wallets(user_id,streak_tokens) values(u,v_value::int) on conflict(user_id) do update set streak_tokens=user_reward_wallets.streak_tokens+excluded.streak_tokens,updated_at=now();else insert into user_unlocks values(u,v_reward,v_value,now()) on conflict do nothing;end if;
  insert into activity_log(user_id,kind,title,xp) values(u,'reward','Claimed quest reward: '||v_value,0);return my_gamification();
end $$;

create or replace function set_my_avatar_accessory(p_accessory text) returns void language plpgsql security definer set search_path=public as $$
begin if p_accessory is not null and not exists(select 1 from user_unlocks where user_id=auth.uid() and kind='accessory' and item_id=p_accessory) then raise exception 'Accessory is locked';end if;update profiles set avatar_accessory=nullif(p_accessory,'none') where id=auth.uid();end $$;

revoke all on function my_gamification(),claim_quest(text),set_my_avatar_accessory(text) from public,anon;grant execute on function my_gamification(),claim_quest(text),set_my_avatar_accessory(text) to authenticated;
