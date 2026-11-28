-- 005: question images (Supabase Storage), image alt text, username-login support (admin password reset),
-- and CSV image columns. Run AFTER 001-004. Safe to re-run.

-- ---------- Images ----------
alter table questions add column if not exists image_alt text;
alter table questions drop constraint if exists questions_image_url_check;
alter table questions add constraint questions_image_url_check
  check (image_url is null or image_url like '%/storage/v1/object/public/question-images/%');

insert into storage.buckets (id, name, public) values ('question-images', 'question-images', true) on conflict (id) do nothing;
drop policy if exists "question images read" on storage.objects;
create policy "question images read" on storage.objects for select using (bucket_id = 'question-images');
drop policy if exists "question images staff upload" on storage.objects;
create policy "question images staff upload" on storage.objects for insert with check (bucket_id = 'question-images' and is_staff());
drop policy if exists "question images admin delete" on storage.objects;
create policy "question images admin delete" on storage.objects for delete using (bucket_id = 'question-images' and is_admin());

-- get_quiz now returns image_alt (return type changed, so drop and recreate)
drop function if exists get_quiz(uuid, int);
create function get_quiz(p_topic uuid, p_count int default 10)
returns table (id uuid, body text, image_url text, image_alt text, options jsonb)
language sql security definer set search_path = public as $$
  select q.id, q.body, q.image_url, q.image_alt, q.options
  from questions q where q.topic_id = p_topic and q.status = 'published'
  order by random() limit least(p_count, 30)
$$;

create or replace function start_mock(p_subject uuid, p_level text, p_count int default 20) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_attempt uuid; v_qs jsonb; v_limit int;
begin
  if v_uid is null then raise exception 'Please log in first'; end if;
  select jsonb_agg(jsonb_build_object('id', x.id, 'body', x.body, 'image_url', x.image_url, 'image_alt', x.image_alt, 'options', x.options)) into v_qs
  from (select q.id, q.body, q.image_url, q.image_alt, q.options
        from questions q join topics t on t.id = q.topic_id
        where t.subject_id = p_subject and t.class_level = p_level and q.status = 'published'
        order by random() limit least(greatest(p_count, 5), 50)) x;
  if v_qs is null then raise exception 'There are no published questions for this mock exam yet'; end if;
  v_limit := jsonb_array_length(v_qs) * 60;
  insert into attempts (user_id, kind, subject_id, time_limit_sec, started_at)
    values (v_uid, 'mock', p_subject, v_limit, now()) returning id into v_attempt;
  return jsonb_build_object('attempt_id', v_attempt, 'time_limit_sec', v_limit, 'questions', v_qs);
end $$;

create or replace function review_queue() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_reviewer() then raise exception 'Reviewers only'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', q.id, 'body', q.body, 'options', q.options, 'image_url', q.image_url, 'image_alt', q.image_alt,
      'correct_id', qa.correct_id, 'explanation', qa.explanation,
      'subject', s.name, 'class_level', t.class_level, 'topic', t.title,
      'creator', coalesce(p.display_name, 'Unknown'), 'is_mine', q.created_by = auth.uid(),
      'submitted_at', q.submitted_at, 'previous_note', q.review_note) order by q.submitted_at)
    from questions q
    join topics t on t.id = q.topic_id join subjects s on s.id = t.subject_id
    left join question_answers qa on qa.question_id = q.id
    left join profiles p on p.id = q.created_by
    where q.status = 'pending'), '[]'::jsonb);
end $$;

-- CSV import: optional image_url / image_alt columns (image must be one uploaded to the question-images bucket)
create or replace function admin_import_questions(p_rows jsonb, p_file text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r jsonb; v_subject uuid; v_topic uuid; v_q uuid; v_level text; v_term int; v_body text; v_status text; v_img text;
  n int := 0; skipped int := 0;
begin
  if not is_staff() then raise exception 'Staff only'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    v_level := upper(trim(r->>'class_level'));
    v_term := coalesce(nullif(trim(r->>'term'), '')::int, 1);
    v_body := trim(r->>'question');
    v_img := nullif(trim(r->>'image_url'), '');
    v_status := lower(coalesce(nullif(trim(r->>'status'), ''), 'pending'));
    if v_status not in ('draft','pending','published') then v_status := 'pending'; end if;
    if v_status = 'published' and not is_admin() then v_status := 'pending'; end if;
    if v_img is not null and v_img not like '%/storage/v1/object/public/question-images/%' then
      raise exception 'image_url must be a picture uploaded in the question bank (row: %)', left(v_body, 40);
    end if;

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

    insert into questions (topic_id, body, image_url, image_alt, options, status, created_by, submitted_at, reviewed_by, reviewed_at) values (
      v_topic, v_body, v_img, nullif(trim(r->>'image_alt'), ''),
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

-- ---------- Username accounts: admins reset passwords (there is no email to reset by) ----------
-- Writes a bcrypt hash straight into auth.users, which GoTrue accepts. TEST THIS on your project first.
create or replace function admin_reset_password(p_email text, p_password text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare v_id uuid;
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  if char_length(p_password) < 6 then raise exception 'Password must be at least 6 characters'; end if;
  select id into v_id from auth.users where lower(email) = lower(trim(p_email));
  if v_id is null then raise exception 'No account found for that login'; end if;
  update auth.users set encrypted_password = crypt(p_password, gen_salt('bf', 10)), updated_at = now() where id = v_id;
end $$;

-- ---------- Permissions ----------
revoke execute on function get_quiz(uuid, int), start_mock(uuid, text, int), review_queue(),
  admin_import_questions(jsonb, text), admin_reset_password(text, text) from public, anon;
grant execute on function get_quiz(uuid, int), start_mock(uuid, text, int), review_queue(),
  admin_import_questions(jsonb, text), admin_reset_password(text, text) to authenticated;
