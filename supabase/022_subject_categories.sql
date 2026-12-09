-- Subject tracks for senior-secondary learners.
-- Apply after 021_class_change_cost.sql.

alter table subjects add column if not exists category text;
alter table subjects drop constraint if exists subjects_category_check;
alter table subjects add constraint subjects_category_check
  check (category is null or category in ('sciences','arts','commercial'));

alter table profiles add column if not exists class_category text;
alter table profiles drop constraint if exists profiles_class_category_check;
alter table profiles add constraint profiles_class_category_check
  check (class_category is null or class_category in ('sciences','arts','commercial'));

create index if not exists subjects_category_idx on subjects(category);

create or replace function subject_allowed_for_student(p_subject uuid,p_uid uuid default auth.uid())
returns boolean language sql stable security definer set search_path=public as $$
  select exists(
    select 1 from subjects s cross join profiles p
    where s.id=p_subject and p.id=p_uid and p.role='student'
      and (p.class_level like 'JSS%' or s.category is null or s.category=p.class_category)
  )
$$;
revoke all on function subject_allowed_for_student(uuid,uuid) from public,anon,authenticated;

create or replace function set_my_class_category(p_category text) returns void
language plpgsql security definer set search_path=public as $$
declare v_level text;
begin
  select class_level into v_level from profiles where id=auth.uid() and role='student';
  if v_level is null then raise exception 'Student accounts only'; end if;
  if v_level like 'SS%' and p_category not in ('sciences','arts','commercial') then
    raise exception 'Choose Sciences, Arts or Commercial';
  end if;
  update profiles set class_category=case when v_level like 'SS%' then p_category else null end where id=auth.uid();
end $$;
revoke all on function set_my_class_category(text) from public,anon;
grant execute on function set_my_class_category(text) to authenticated;

create or replace function handle_new_user() returns trigger language plpgsql security definer set search_path=public as $$
declare v_level text:=coalesce(nullif(new.raw_user_meta_data->>'class_level',''),'SS1');v_category text:=nullif(new.raw_user_meta_data->>'class_category','');
begin
  if v_level not like 'SS%' then v_category:=null; end if;
  if v_level like 'SS%' and v_category not in ('sciences','arts','commercial') then v_category:='sciences'; end if;
  insert into profiles(id,display_name,school_id,class_level,avatar,class_category)
  values(new.id,coalesce(nullif(new.raw_user_meta_data->>'display_name',''),'Learner'),nullif(new.raw_user_meta_data->>'school_id','')::uuid,v_level,coalesce(nullif(new.raw_user_meta_data->>'avatar',''),'a1'),v_category)
  on conflict(id) do nothing;
  insert into user_stats(user_id) values(new.id) on conflict(user_id) do nothing;
  return new;
end $$;

drop function if exists get_quiz(uuid,int);
create function get_quiz(p_topic uuid,p_count int default 10)
returns table(id uuid,body text,image_url text,image_alt text,options jsonb,question_type text,match_choices jsonb,passage_text text,passage_group text)
language plpgsql security definer set search_path=public as $$
declare v_subject uuid;v_level text;
begin
  if auth.uid() is null then raise exception 'Please log in first';end if;
  if not is_student() then raise exception 'Student accounts only';end if;
  select t.subject_id,t.class_level into v_subject,v_level from topics t where t.id=p_topic;
  if v_level is distinct from (select class_level from profiles where id=auth.uid()) or not subject_allowed_for_student(v_subject,auth.uid()) then raise exception 'This subject is not available for your class category';end if;
  return query select q.id,q.body,q.image_url,q.image_alt,q.options,q.question_type,q.match_choices,q.passage_text,q.passage_group
    from questions q where q.topic_id=p_topic and q.status='published'
    order by q.passage_group nulls last,random() limit least(p_count,30);
end $$;

create or replace function start_mock(p_subject uuid,p_level text,p_count int default 20) returns jsonb
language plpgsql security definer set search_path=public as $$
declare v_uid uuid:=auth.uid();v_attempt uuid;v_qs jsonb;v_limit int;v_my_level text;
begin
  if v_uid is null then raise exception 'Please log in first';end if;
  if not is_student() then raise exception 'Student accounts only';end if;
  select class_level into v_my_level from profiles where id=v_uid;
  if p_level<>v_my_level or not subject_allowed_for_student(p_subject,v_uid) then raise exception 'This subject is not available for your class category';end if;
  select jsonb_agg(jsonb_build_object('id',x.id,'body',x.body,'image_url',x.image_url,'image_alt',x.image_alt,'options',x.options,'question_type',x.question_type,'match_choices',x.match_choices,'passage_text',x.passage_text,'passage_group',x.passage_group)) into v_qs
  from(select q.id,q.body,q.image_url,q.image_alt,q.options,q.question_type,q.match_choices,q.passage_text,q.passage_group from questions q join topics t on t.id=q.topic_id where t.subject_id=p_subject and t.class_level=p_level and q.status='published' order by random() limit least(greatest(p_count,5),50))x;
  if v_qs is null then raise exception 'There are no published questions for this mock exam yet';end if;
  v_limit:=jsonb_array_length(v_qs)*60;
  insert into attempts(user_id,kind,subject_id,time_limit_sec,started_at) values(v_uid,'mock',p_subject,v_limit,now()) returning id into v_attempt;
  return jsonb_build_object('attempt_id',v_attempt,'time_limit_sec',v_limit,'questions',v_qs);
end $$;

revoke all on function get_quiz(uuid,int),start_mock(uuid,text,int) from public,anon;
grant execute on function get_quiz(uuid,int),start_mock(uuid,text,int) to authenticated;
