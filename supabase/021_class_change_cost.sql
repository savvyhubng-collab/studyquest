-- Charge students 500 XP whenever they change class.
-- Apply after 020_content_quality.sql.

create or replace function update_my_profile(p_display_name text,p_school_id uuid,p_class_level text,p_avatar text)
returns void language plpgsql security definer set search_path=public as $$
declare
  v_uid uuid:=auth.uid();v_name text:=trim(p_display_name);v_old_level text;v_role text;v_xp int;c_cost constant int:=500;
begin
  if v_uid is null then raise exception 'Please log in first';end if;
  if length(v_name)<2 or length(v_name)>20 then raise exception 'Nickname must be 2 to 20 characters';end if;
  if p_class_level not in ('JSS1','JSS2','JSS3','SS1','SS2','SS3') then raise exception 'Invalid class level';end if;
  if p_avatar not in ('a1','a2','a3','a4','a5','a6','a7','a8') then raise exception 'Invalid avatar';end if;
  if not (exists(select 1 from schools where id=p_school_id and active) or exists(select 1 from profiles where id=v_uid and school_id=p_school_id)) then raise exception 'Choose a school from the list';end if;

  select class_level,role into v_old_level,v_role from profiles where id=v_uid for update;
  if v_role<>'student' then raise exception 'Student accounts only';end if;
  if p_class_level<>v_old_level then
    select total_xp into v_xp from user_stats where user_id=v_uid for update;
    if coalesce(v_xp,0)<c_cost then raise exception 'INSUFFICIENT_POINTS: Changing class costs 500 XP. You currently have % XP.',coalesce(v_xp,0);end if;
    update user_stats set total_xp=total_xp-c_cost where user_id=v_uid;
    insert into xp_events(user_id,amount,reason) values(v_uid,-c_cost,'class_change');
    insert into activity_log(user_id,kind,title,xp) values(v_uid,'class_change','Changed class from '||v_old_level||' to '||p_class_level,-c_cost);
  end if;
  update profiles set display_name=v_name,school_id=p_school_id,class_level=p_class_level,avatar=p_avatar where id=v_uid;
end $$;

revoke all on function update_my_profile(text,uuid,text,text) from public,anon;
grant execute on function update_my_profile(text,uuid,text,text) to authenticated;
