-- 004: reviewer workflow. Run AFTER 001-003. Safe to re-run.
-- Flow: draft -> (writer submits) pending -> (reviewer approves) published, or returned to draft with a note.
-- Roles: student | contributor (writes drafts) | reviewer (reviews + writes) | admin (everything).

alter table profiles drop constraint if exists profiles_role_check;
alter table profiles add constraint profiles_role_check check (role in ('student','contributor','reviewer','admin'));

alter table questions add column if not exists reviewed_by uuid references profiles;
alter table questions add column if not exists reviewed_at timestamptz;
alter table questions add column if not exists review_note text;
alter table questions add column if not exists submitted_at timestamptz;

alter table questions drop constraint if exists questions_status_check;
update questions set status = 'pending', submitted_at = now() where status = 'reviewed';
alter table questions add constraint questions_status_check check (status in ('draft','pending','published'));
create index if not exists questions_status_idx on questions (status, submitted_at);

-- ---------- Role helpers ----------
create or replace function is_staff() returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role in ('contributor','reviewer','admin'))
$$;
create or replace function is_reviewer() returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role in ('reviewer','admin'))
$$;

-- ---------- RLS: writers manage only their own drafts; students still see published only ----------
drop policy if exists "questions read" on questions;
create policy "questions read" on questions for select using (status = 'published' or is_reviewer() or created_by = auth.uid());

drop policy if exists "questions staff insert" on questions;
create policy "questions staff insert" on questions for insert
  with check (is_staff() and created_by = auth.uid() and status = 'draft');

drop policy if exists "questions staff update" on questions;
create policy "questions staff update" on questions for update
  using (is_staff() and created_by = auth.uid() and status = 'draft')
  with check (is_staff() and created_by = auth.uid() and status = 'draft');

drop policy if exists "answers staff read" on question_answers;
create policy "answers staff read" on question_answers for select
  using (is_staff() and exists (select 1 from questions q where q.id = question_id and q.created_by = auth.uid()));
drop policy if exists "answers staff insert" on question_answers;
create policy "answers staff insert" on question_answers for insert
  with check (is_staff() and exists (select 1 from questions q where q.id = question_id and q.created_by = auth.uid() and q.status = 'draft'));
drop policy if exists "answers staff update" on question_answers;
create policy "answers staff update" on question_answers for update
  using (is_staff() and exists (select 1 from questions q where q.id = question_id and q.created_by = auth.uid() and q.status = 'draft'))
  with check (is_staff() and exists (select 1 from questions q where q.id = question_id and q.created_by = auth.uid() and q.status = 'draft'));

-- ---------- Workflow functions ----------
create or replace function submit_for_review(p_ids uuid[]) returns int
language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  if not is_staff() then raise exception 'Staff only'; end if;
  update questions set status = 'pending', submitted_at = now()
    where id = any(p_ids) and status = 'draft' and (created_by = auth.uid() or is_admin());
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- p_action: 'approve' (publishes) or 'return' (back to draft, note required)
create or replace function review_question(p_id uuid, p_action text, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare v_q questions%rowtype;
begin
  if not is_reviewer() then raise exception 'Reviewers only'; end if;
  select * into v_q from questions where id = p_id and status = 'pending' for update;
  if not found then raise exception 'This question is not waiting for review'; end if;
  if v_q.created_by = auth.uid() and not is_admin() then raise exception 'You cannot review your own question'; end if;
  if p_action = 'approve' then
    update questions set status = 'published', reviewed_by = auth.uid(), reviewed_at = now(), review_note = null where id = p_id;
  elsif p_action = 'return' then
    if coalesce(trim(p_note), '') = '' then raise exception 'Add a note so the writer knows what to fix'; end if;
    update questions set status = 'draft', reviewed_by = auth.uid(), reviewed_at = now(), review_note = trim(p_note) where id = p_id;
  else
    raise exception 'Unknown action';
  end if;
end $$;

-- Pull a wrong published question back to draft (reviewers and admins)
create or replace function unpublish_question(p_id uuid, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_reviewer() then raise exception 'Reviewers only'; end if;
  if coalesce(trim(p_note), '') = '' then raise exception 'Add a note explaining the problem'; end if;
  update questions set status = 'draft', reviewed_by = auth.uid(), reviewed_at = now(), review_note = trim(p_note)
    where id = p_id and status = 'published';
end $$;

-- Review queue including the answer key (reviewers never get direct access to question_answers)
create or replace function review_queue() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_reviewer() then raise exception 'Reviewers only'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', q.id, 'body', q.body, 'options', q.options, 'correct_id', qa.correct_id, 'explanation', qa.explanation,
      'subject', s.name, 'class_level', t.class_level, 'topic', t.title,
      'creator', coalesce(p.display_name, 'Unknown'), 'is_mine', q.created_by = auth.uid(),
      'submitted_at', q.submitted_at, 'previous_note', q.review_note) order by q.submitted_at)
    from questions q
    join topics t on t.id = q.topic_id join subjects s on s.id = t.subject_id
    left join question_answers qa on qa.question_id = q.id
    left join profiles p on p.id = q.created_by
    where q.status = 'pending'), '[]'::jsonb);
end $$;

-- ---------- Team management (admin) ----------
create or replace function admin_set_role(p_email text, p_role text) returns void
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  if p_role not in ('student','contributor','reviewer','admin') then raise exception 'Invalid role'; end if;
  select id into v_id from auth.users where lower(email) = lower(trim(p_email));
  if v_id is null then raise exception 'No account with that email. They need to sign up first.'; end if;
  if v_id = auth.uid() and p_role <> 'admin' then raise exception 'You cannot remove your own admin role'; end if;
  update profiles set role = p_role where id = v_id;
end $$;

create or replace function admin_list_staff() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'email', u.email, 'display_name', p.display_name, 'role', p.role) order by p.role, u.email)
    from profiles p join auth.users u on u.id = p.id where p.role <> 'student'), '[]'::jsonb);
end $$;

-- ---------- CSV import: staff can import; rows go to the review queue by default ----------
create or replace function admin_import_questions(p_rows jsonb, p_file text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r jsonb; v_subject uuid; v_topic uuid; v_q uuid; v_level text; v_term int; v_body text; v_status text;
  n int := 0; skipped int := 0;
begin
  if not is_staff() then raise exception 'Staff only'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    v_level := upper(trim(r->>'class_level'));
    v_term := coalesce(nullif(trim(r->>'term'), '')::int, 1);
    v_body := trim(r->>'question');
    v_status := lower(coalesce(nullif(trim(r->>'status'), ''), 'pending'));
    if v_status not in ('draft','pending','published') then v_status := 'pending'; end if;
    if v_status = 'published' and not is_admin() then v_status := 'pending'; end if;

    select id into v_subject from subjects where name = trim(r->>'subject');
    if v_subject is null then
      if not is_admin() then raise exception 'Unknown subject "%": ask an admin to create it first', trim(r->>'subject'); end if;
      insert into subjects (name) values (trim(r->>'subject')) returning id into v_subject;
    end if;
    select id into v_topic from topics
      where subject_id = v_subject and class_level = v_level and term = v_term and lower(title) = lower(trim(r->>'topic'));
    if v_topic is null then
      if not is_admin() then raise exception 'Unknown topic "%": ask an admin to create it first', trim(r->>'topic'); end if;
      insert into topics (subject_id, class_level, term, title) values (v_subject, v_level, v_term, trim(r->>'topic')) returning id into v_topic;
    end if;

    if exists (select 1 from questions where topic_id = v_topic and body = v_body) then skipped := skipped + 1; continue; end if;

    insert into questions (topic_id, body, options, status, created_by, submitted_at, reviewed_by, reviewed_at) values (
      v_topic, v_body,
      jsonb_build_array(
        jsonb_build_object('id','a','text', trim(r->>'option_a')), jsonb_build_object('id','b','text', trim(r->>'option_b')),
        jsonb_build_object('id','c','text', trim(r->>'option_c')), jsonb_build_object('id','d','text', trim(r->>'option_d'))),
      v_status, auth.uid(),
      case when v_status = 'pending' then now() end,
      case when v_status = 'published' then auth.uid() end,
      case when v_status = 'published' then now() end) returning id into v_q;
    insert into question_answers (question_id, correct_id, explanation)
      values (v_q, lower(trim(r->>'correct')), nullif(trim(r->>'explanation'), ''));
    n := n + 1;
  end loop;
  insert into import_batches (uploaded_by, file_name, row_count) values (auth.uid(), p_file, n);
  return jsonb_build_object('inserted', n, 'skipped', skipped);
end $$;

-- ---------- Permissions ----------
revoke execute on function submit_for_review(uuid[]), review_question(uuid, text, text), unpublish_question(uuid, text),
  review_queue(), admin_set_role(text, text), admin_list_staff(), admin_import_questions(jsonb, text) from public, anon;
grant execute on function submit_for_review(uuid[]), review_question(uuid, text, text), unpublish_question(uuid, text),
  review_queue(), admin_set_role(text, text), admin_list_staff(), admin_import_questions(jsonb, text) to authenticated;
