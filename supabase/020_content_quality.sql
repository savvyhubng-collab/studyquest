-- Batch 9: content quality, recoverable archiving, reporting, history and import preflight.
-- Apply after 019_gamification_rewards.sql.

alter table questions add column if not exists archived_at timestamptz;
alter table questions add column if not exists archived_by uuid references profiles;
alter table questions add column if not exists performance_difficulty text;
alter table questions add column if not exists performance_attempts int not null default 0;
alter table questions add column if not exists performance_accuracy numeric(5,2);
alter table questions drop constraint if exists questions_status_check;
alter table questions add constraint questions_status_check check(status in ('draft','pending','published','archived'));
alter table questions drop constraint if exists questions_performance_difficulty_check;
alter table questions add constraint questions_performance_difficulty_check check(performance_difficulty is null or performance_difficulty in ('easy','medium','hard'));

create table if not exists question_versions(
  id bigint generated always as identity primary key,
  question_id uuid not null,
  version_no int not null,
  snapshot jsonb not null,
  changed_by uuid references profiles,
  changed_at timestamptz not null default now(),
  change_kind text not null default 'edit',
  unique(question_id,version_no)
);
create table if not exists question_reports(
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references questions on delete cascade,
  user_id uuid not null references profiles on delete cascade,
  reason text not null check(reason in ('incorrect_answer','unclear','typo','broken_image','other')),
  details text,
  status text not null default 'open' check(status in ('open','resolved','dismissed')),
  resolved_by uuid references profiles,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists question_reports_one_open on question_reports(question_id,user_id) where status='open';
create table if not exists question_images(
  id uuid primary key default gen_random_uuid(),
  url text not null unique,
  alt_text text,
  file_name text,
  uploaded_by uuid references profiles,
  created_at timestamptz not null default now()
);
insert into question_images(url,alt_text,file_name,uploaded_by)
select distinct on(q.image_url) q.image_url,q.image_alt,'Existing question image',q.created_by
from questions q where q.image_url is not null
on conflict(url) do nothing;

alter table question_versions enable row level security;
alter table question_reports enable row level security;
alter table question_images enable row level security;
drop policy if exists question_versions_staff_read on question_versions;
create policy question_versions_staff_read on question_versions for select using(is_staff());
drop policy if exists question_reports_own_read on question_reports;
create policy question_reports_own_read on question_reports for select using(user_id=auth.uid() or is_reviewer());
drop policy if exists question_images_staff_read on question_images;
create policy question_images_staff_read on question_images for select using(is_staff());
drop policy if exists question_images_staff_insert on question_images;
create policy question_images_staff_insert on question_images for insert with check(is_staff() and uploaded_by=auth.uid());

create or replace function _prevent_question_duplicate() returns trigger language plpgsql set search_path=public as $$
begin
  if new.status<>'archived' and exists(
    select 1 from questions q where q.topic_id=new.topic_id and q.id<>new.id and q.status<>'archived'
      and lower(regexp_replace(trim(q.body),'s+',' ','g'))=lower(regexp_replace(trim(new.body),'s+',' ','g'))
  ) then raise exception 'A matching question already exists in this topic';end if;
  return new;
end $$;
drop trigger if exists prevent_question_duplicate on questions;
create trigger prevent_question_duplicate before insert or update of topic_id,body,status on questions for each row execute function _prevent_question_duplicate();

create or replace function _question_snapshot(p_id uuid) returns jsonb language sql security definer stable set search_path=public as $$
  select jsonb_build_object(
    'question',to_jsonb(q)-'created_at',
    'answer',case when is_staff() then to_jsonb(qa) else null end)
  from questions q left join question_answers qa on qa.question_id=q.id where q.id=p_id
$$;

create or replace function _capture_question_version() returns trigger language plpgsql security definer set search_path=public as $$
declare v_id uuid:=coalesce(new.id,old.id);v_kind text:='edit';
begin
  if tg_op='INSERT' then v_kind:='created';elsif tg_op='DELETE' then v_kind:='deleted';elsif new.status='archived' and old.status<>'archived' then v_kind:='archived';end if;
  insert into question_versions(question_id,version_no,snapshot,changed_by,change_kind)
  values(v_id,coalesce((select max(version_no)+1 from question_versions where question_id=v_id),1),
    case when tg_op='DELETE' then jsonb_build_object('question',to_jsonb(old)) else _question_snapshot(v_id) end,
    auth.uid(),v_kind);
  return coalesce(new,old);
end $$;
drop trigger if exists question_version_after_change on questions;
create trigger question_version_after_change after insert or update or delete on questions for each row execute function _capture_question_version();

create or replace function _capture_answer_version() returns trigger language plpgsql security definer set search_path=public as $$
declare v_id uuid:=coalesce(new.question_id,old.question_id);
begin
  insert into question_versions(question_id,version_no,snapshot,changed_by,change_kind)
  values(v_id,coalesce((select max(version_no)+1 from question_versions where question_id=v_id),1),
    _question_snapshot(v_id),auth.uid(),'answer_edit');
  return coalesce(new,old);
end $$;
drop trigger if exists question_answer_version_after_change on question_answers;
create trigger question_answer_version_after_change after insert or update on question_answers for each row execute function _capture_answer_version();

create or replace function archive_question(p_id uuid) returns void language plpgsql security definer set search_path=public as $$
begin
  if not is_admin() then raise exception 'Admins only';end if;
  update questions set status='archived',archived_at=now(),archived_by=auth.uid() where id=p_id and status<>'archived';
  if not found then raise exception 'Question was not found or is already archived';end if;
end $$;
create or replace function restore_question(p_id uuid) returns void language plpgsql security definer set search_path=public as $$
begin
  if not is_admin() then raise exception 'Admins only';end if;
  update questions set status='draft',archived_at=null,archived_by=null,review_note='Restored from archive' where id=p_id and status='archived';
  if not found then raise exception 'Archived question not found';end if;
end $$;

create or replace function report_question(p_question uuid,p_reason text,p_details text default null) returns void language plpgsql security definer set search_path=public as $$
begin
  if auth.uid() is null or not is_student() then raise exception 'Student accounts only';end if;
  if p_reason not in ('incorrect_answer','unclear','typo','broken_image','other') then raise exception 'Choose a valid reason';end if;
  if not exists(select 1 from questions where id=p_question and status='published') then raise exception 'Question is not available';end if;
  insert into question_reports(question_id,user_id,reason,details) values(p_question,auth.uid(),p_reason,nullif(trim(p_details),''));
exception when unique_violation then raise exception 'You already reported this question';
end $$;
create or replace function admin_question_reports() returns jsonb language sql security definer set search_path=public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'question_id',r.question_id,'body',q.body,'reason',r.reason,'details',r.details,'status',r.status,'created_at',r.created_at,'reporter',p.display_name) order by r.created_at desc),'[]'::jsonb)
  from question_reports r join questions q on q.id=r.question_id join profiles p on p.id=r.user_id where is_reviewer()
$$;
create or replace function resolve_question_report(p_id uuid,p_status text) returns void language plpgsql security definer set search_path=public as $$
begin
  if not is_reviewer() then raise exception 'Reviewers only';end if;
  if p_status not in ('resolved','dismissed') then raise exception 'Invalid resolution';end if;
  update question_reports set status=p_status,resolved_by=auth.uid(),resolved_at=now() where id=p_id and status='open';
end $$;

create or replace function question_history(p_id uuid) returns jsonb language sql security definer set search_path=public as $$
  select case when is_staff() then coalesce(jsonb_agg(jsonb_build_object('version',version_no,'kind',change_kind,'changed_at',changed_at,'snapshot',snapshot) order by version_no desc),'[]'::jsonb) else '[]'::jsonb end
  from question_versions where question_id=p_id
$$;

create or replace function _refresh_question_difficulty(p_id uuid) returns void language plpgsql security definer set search_path=public as $$
declare v_total int;v_correct int;v_accuracy numeric;
begin
  select count(*),count(*) filter(where is_correct) into v_total,v_correct from attempt_answers where question_id=p_id;
  v_accuracy:=case when v_total=0 then null else round(v_correct*100.0/v_total,2) end;
  update questions set performance_attempts=v_total,performance_accuracy=v_accuracy,
    performance_difficulty=case when v_total<10 then null when v_accuracy>=75 then 'easy' when v_accuracy>=45 then 'medium' else 'hard' end where id=p_id;
end $$;
with performance as(
  select question_id,count(*)::int total,count(*) filter(where is_correct)::int correct from attempt_answers group by question_id
) update questions q set performance_attempts=p.total,performance_accuracy=round(p.correct*100.0/p.total,2),
  performance_difficulty=case when p.total<10 then null when p.correct*100.0/p.total>=75 then 'easy' when p.correct*100.0/p.total>=45 then 'medium' else 'hard' end
from performance p where p.question_id=q.id;
create or replace function _difficulty_after_answer() returns trigger language plpgsql security definer set search_path=public as $$
begin perform _refresh_question_difficulty(new.question_id);return new;end $$;
drop trigger if exists difficulty_after_answer on attempt_answers;
create trigger difficulty_after_answer after insert or update of is_correct on attempt_answers for each row execute function _difficulty_after_answer();

create or replace function preview_question_import(p_rows jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare r jsonb;i int:=0;v_duplicate boolean;v_subject boolean;v_topic boolean;v_key text;v_seen text[]:='{}';v_results jsonb:='[]';
begin
  if not is_staff() then raise exception 'Staff only';end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    i:=i+1;v_key:=lower(regexp_replace(trim(r->>'subject')||'|'||trim(r->>'class_level')||'|'||trim(r->>'topic')||'|'||trim(r->>'question'),'s+',' ','g'));
    select exists(select 1 from subjects where lower(name)=lower(trim(r->>'subject'))) into v_subject;
    select exists(select 1 from questions q join topics t on t.id=q.topic_id join subjects s on s.id=t.subject_id where lower(s.name)=lower(trim(r->>'subject')) and t.class_level=upper(trim(r->>'class_level')) and lower(t.title)=lower(trim(r->>'topic')) and lower(regexp_replace(trim(q.body),'s+',' ','g'))=lower(regexp_replace(trim(r->>'question'),'s+',' ','g'))) into v_duplicate;
    select exists(select 1 from topics t join subjects s on s.id=t.subject_id where lower(s.name)=lower(trim(r->>'subject')) and t.class_level=upper(trim(r->>'class_level')) and lower(t.title)=lower(trim(r->>'topic'))) into v_topic;
    v_results:=v_results||jsonb_build_object('row',i,'duplicate',v_duplicate or v_key=any(v_seen),'database_duplicate',v_duplicate,'subject_exists',v_subject,'topic_exists',v_topic);
    v_seen:=array_append(v_seen,v_key);
  end loop;
  return v_results;
end $$;

revoke all on function archive_question(uuid),restore_question(uuid),report_question(uuid,text,text),admin_question_reports(),resolve_question_report(uuid,text),question_history(uuid),preview_question_import(jsonb) from public,anon;
grant execute on function archive_question(uuid),restore_question(uuid),report_question(uuid,text,text),admin_question_reports(),resolve_question_report(uuid,text),question_history(uuid),preview_question_import(jsonb) to authenticated;
