-- 008: Educational topic introductions and CSV import support.
-- Run after 007_student_only_quizzes.sql.

alter table topics add column if not exists summary text;
alter table topics add column if not exists learning_objectives text[] not null default '{}';
alter table topics add column if not exists key_points text[] not null default '{}';
alter table topics add column if not exists intro_updated_at timestamptz;

alter table topics drop constraint if exists topics_summary_length;
alter table topics add constraint topics_summary_length check (summary is null or char_length(summary) <= 4000);
alter table topics drop constraint if exists topics_learning_objectives_limit;
alter table topics add constraint topics_learning_objectives_limit check (cardinality(learning_objectives) <= 10);
alter table topics drop constraint if exists topics_key_points_limit;
alter table topics add constraint topics_key_points_limit check (cardinality(key_points) <= 10);

create or replace function admin_import_questions(p_rows jsonb, p_file text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r jsonb; v_subject uuid; v_topic uuid; v_q uuid; v_level text; v_term int; v_body text; v_status text; v_img text;
  v_summary text; v_objectives text[]; v_points text[];
  n int := 0; skipped int := 0;
begin
  if not is_staff() then raise exception 'Staff only'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    v_level := upper(trim(r->>'class_level'));
    v_term := coalesce(nullif(trim(r->>'term'), '')::int, 1);
    v_body := trim(r->>'question');
    v_img := nullif(trim(r->>'image_url'), '');
    v_status := lower(coalesce(nullif(trim(r->>'status'), ''), 'pending'));
    v_summary := nullif(trim(r->>'topic_summary'), '');
    v_objectives := case when nullif(trim(r->>'learning_objectives'), '') is null then null else regexp_split_to_array(trim(r->>'learning_objectives'), '\s*\|\s*') end;
    v_points := case when nullif(trim(r->>'key_points'), '') is null then null else regexp_split_to_array(trim(r->>'key_points'), '\s*\|\s*') end;
    if v_summary is not null and char_length(v_summary) > 4000 then raise exception 'topic_summary is too long (topic: %)', trim(r->>'topic'); end if;
    if coalesce(cardinality(v_objectives), 0) > 10 then raise exception 'Use at most 10 learning objectives (topic: %)', trim(r->>'topic'); end if;
    if coalesce(cardinality(v_points), 0) > 10 then raise exception 'Use at most 10 key points (topic: %)', trim(r->>'topic'); end if;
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
      insert into topics (subject_id, class_level, term, title, summary, learning_objectives, key_points, intro_updated_at)
      values (v_subject, v_level, v_term, trim(r->>'topic'), v_summary, coalesce(v_objectives, '{}'), coalesce(v_points, '{}'), case when v_summary is not null or v_objectives is not null or v_points is not null then now() end)
      returning id into v_topic;
    elsif v_summary is not null or v_objectives is not null or v_points is not null then
      update topics set
        summary = coalesce(v_summary, summary),
        learning_objectives = coalesce(v_objectives, learning_objectives),
        key_points = coalesce(v_points, key_points),
        intro_updated_at = now()
      where id = v_topic;
    end if;

    if exists (select 1 from questions where topic_id = v_topic and body = v_body) then skipped := skipped + 1; continue; end if;
    insert into questions (topic_id, body, image_url, image_alt, options, status, created_by, submitted_at, reviewed_by, reviewed_at) values (
      v_topic, v_body, v_img, nullif(trim(r->>'image_alt'), ''),
      jsonb_build_array(
        jsonb_build_object('id','a','text',trim(r->>'option_a')), jsonb_build_object('id','b','text',trim(r->>'option_b')),
        jsonb_build_object('id','c','text',trim(r->>'option_c')), jsonb_build_object('id','d','text',trim(r->>'option_d'))),
      v_status, auth.uid(), case when v_status = 'pending' then now() end,
      case when v_status = 'published' then auth.uid() end, case when v_status = 'published' then now() end) returning id into v_q;
    insert into question_answers (question_id, correct_id, explanation)
      values (v_q, lower(trim(r->>'correct')), nullif(trim(r->>'explanation'), ''));
    n := n + 1;
  end loop;
  insert into import_batches (uploaded_by, file_name, row_count) values (auth.uid(), p_file, n);
  return jsonb_build_object('inserted', n, 'skipped', skipped);
end $$;

revoke execute on function admin_import_questions(jsonb, text) from public, anon;
grant execute on function admin_import_questions(jsonb, text) to authenticated;
