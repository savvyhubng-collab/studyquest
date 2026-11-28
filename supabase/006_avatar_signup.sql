-- 006: validate preset avatars and populate them safely during signup.

alter table profiles drop constraint if exists profiles_avatar_check;
alter table profiles add constraint profiles_avatar_check check (avatar ~ '^a[1-8]$');

create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_avatar text := coalesce(nullif(new.raw_user_meta_data->>'avatar', ''), 'a1');
begin
  if v_avatar !~ '^a[1-8]$' then v_avatar := 'a1'; end if;
  insert into profiles (id, display_name, school_id, class_level, avatar)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data->>'display_name',''), 'Student'),
    nullif(new.raw_user_meta_data->>'school_id','')::uuid,
    coalesce(nullif(new.raw_user_meta_data->>'class_level',''), 'SS1'),
    v_avatar
  );
  insert into user_stats (user_id) values (new.id);
  return new;
end $$;