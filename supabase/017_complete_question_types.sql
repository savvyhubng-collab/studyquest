-- Batch 5D: ordering, image labelling and advanced CSV import.
-- Apply after 016_exam_readiness.sql.

alter table questions drop constraint if exists questions_question_type_check;
alter table questions add constraint questions_question_type_check check (question_type in (
  'single','true_false','multiple_select','fill_blank','numeric','matching','ordering','image_labeling'
));

-- Image labelling uses the question image plus marker prompts in options and labels
-- in match_choices. Its answer format is the same deterministic prompt=label map as matching.
create or replace function check_practice_answer(p_question uuid, p_selected text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_correct text; v_explanation text; v_type text; v_accepted jsonb; v_tolerance numeric; v_ok boolean;
begin
  if auth.uid() is null then raise exception 'Please log in first'; end if;
  if not is_student() then raise exception 'Only students can take quizzes'; end if;
  select qa.correct_id, qa.explanation, q.question_type, qa.acceptable_answers, qa.numeric_tolerance
    into v_correct, v_explanation, v_type, v_accepted, v_tolerance
  from questions q join question_answers qa on qa.question_id = q.id
  where q.id = p_question and q.status = 'published';
  if v_correct is null then raise exception 'Question is not available'; end if;
  if nullif(trim(coalesce(p_selected, '')), '') is null then raise exception 'Enter an answer'; end if;
  if v_type not in ('fill_blank','numeric','matching','ordering','image_labeling') and not exists (
    select 1 from questions q, jsonb_array_elements(q.options) o where q.id = p_question and
      (o->>'id' = p_selected or (v_type = 'multiple_select' and o->>'id' = any(string_to_array(p_selected, ','))))
  ) then raise exception 'Choose a valid answer'; end if;
  v_ok := case
    when v_type = 'fill_blank' then exists (
      select 1 from jsonb_array_elements_text(case when jsonb_array_length(coalesce(v_accepted, '[]'::jsonb)) > 0 then v_accepted else jsonb_build_array(v_correct) end) accepted
      where lower(regexp_replace(trim(accepted), '\s+', ' ', 'g')) = lower(regexp_replace(trim(p_selected), '\s+', ' ', 'g')))
    when v_type = 'numeric' then p_selected ~ '^[+-]?(\d+(\.\d*)?|\.\d+)$' and abs(p_selected::numeric - v_correct::numeric) <= coalesce(v_tolerance, 0)
    else p_selected = v_correct end;
  return jsonb_build_object('is_correct', v_ok, 'correct_id', v_correct, 'explanation', v_explanation);
end $$;

create or replace function admin_import_questions(p_rows jsonb, p_file text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r jsonb; v_subject uuid; v_topic uuid; v_q uuid; v_level text; v_term int; v_body text; v_status text; v_type text;
  v_options jsonb; v_matches jsonb; v_correct text; v_accepted jsonb; v_count int; n int := 0; skipped int := 0;
begin
  if not is_staff() then raise exception 'Staff only'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    v_level := upper(trim(r->>'class_level')); v_term := coalesce(nullif(trim(r->>'term'), '')::int, 1);
    v_body := trim(r->>'question'); v_type := lower(coalesce(nullif(trim(r->>'question_type'), ''), 'single'));
    v_status := lower(coalesce(nullif(trim(r->>'status'), ''), 'pending'));
    if v_status not in ('draft','pending','published') then v_status := 'pending'; end if;
    if v_status = 'published' and not is_admin() then v_status := 'pending'; end if;
    select id into v_subject from subjects where lower(name) = lower(trim(r->>'subject'));
    if v_subject is null then
      if not is_admin() then raise exception 'Unknown subject'; end if;
      insert into subjects(name) values(trim(r->>'subject')) returning id into v_subject;
    end if;
    select id into v_topic from topics where subject_id=v_subject and class_level=v_level and term=v_term and lower(title)=lower(trim(r->>'topic'));
    if v_topic is null then
      if not is_admin() then raise exception 'Unknown topic'; end if;
      insert into topics(subject_id,class_level,term,title) values(v_subject,v_level,v_term,trim(r->>'topic')) returning id into v_topic;
    end if;
    update topics set summary=coalesce(nullif(trim(r->>'topic_summary'),''),summary),
      learning_objectives=case when nullif(trim(r->>'learning_objectives'),'') is null then learning_objectives else regexp_split_to_array(trim(r->>'learning_objectives'), '\s*\|\s*') end,
      key_points=case when nullif(trim(r->>'key_points'),'') is null then key_points else regexp_split_to_array(trim(r->>'key_points'), '\s*\|\s*') end where id=v_topic;
    if exists(select 1 from questions where topic_id=v_topic and lower(body)=lower(v_body)) then skipped:=skipped+1; continue; end if;
    v_options := '[]'::jsonb;
    for v_count in 1..4 loop
      if nullif(trim(r->>('option_' || chr(96+v_count))), '') is not null then
        v_options := v_options || jsonb_build_object('id',chr(96+v_count),'text',trim(r->>('option_' || chr(96+v_count))));
      end if;
    end loop;
    if v_type='true_false' and jsonb_array_length(v_options)=0 then v_options:=jsonb_build_array(jsonb_build_object('id','a','text','True'),jsonb_build_object('id','b','text','False')); end if;
    v_matches := '[]'::jsonb;
    if v_type in ('matching','image_labeling') then
      for v_count in 1..jsonb_array_length(v_options) loop
        v_matches := v_matches || jsonb_build_object('id',v_count::text,'text',trim(r->>('match_' || chr(96+v_count))));
      end loop;
    end if;
    v_correct := lower(trim(r->>'correct'));
    if v_type='true_false' then v_correct:=case v_correct when 'true' then 'a' when 'false' then 'b' else v_correct end; end if;
    if v_type in ('multiple_select','ordering') then v_correct:=replace(v_correct,'|',','); end if;
    if v_type in ('matching','image_labeling') then
      select string_agg((x-1)::text || '=' || x::text, ',' order by x) into v_correct from generate_series(1,jsonb_array_length(v_options)) x;
      v_correct := regexp_replace(v_correct, '(^|,)0=', '\1a=');
      for v_count in 2..jsonb_array_length(v_options) loop v_correct:=replace(v_correct,','||(v_count-1)::text||'=',','||chr(96+v_count)||'='); end loop;
    end if;
    insert into questions(topic_id,body,options,question_type,match_choices,passage_text,passage_group,status,created_by,submitted_at,reviewed_by,reviewed_at,image_url,image_alt)
    values(v_topic,v_body,v_options,v_type,v_matches,nullif(trim(r->>'passage_text'),''),nullif(trim(r->>'passage_group'),''),v_status,auth.uid(),case when v_status='pending' then now() end,case when v_status='published' then auth.uid() end,case when v_status='published' then now() end,nullif(trim(r->>'image_url'),''),nullif(trim(r->>'image_alt'),'')) returning id into v_q;
    select coalesce(jsonb_agg(trim(x)), '[]'::jsonb) into v_accepted from unnest(string_to_array(coalesce(r->>'acceptable_answers',''),'|')) x where trim(x)<>'';
    if v_type='fill_blank' and not (v_accepted @> jsonb_build_array(v_correct)) then v_accepted:=v_accepted||to_jsonb(v_correct); end if;
    insert into question_answers(question_id,correct_id,acceptable_answers,numeric_tolerance,explanation)
    values(v_q,v_correct,v_accepted,case when v_type='numeric' then coalesce(nullif(trim(r->>'numeric_tolerance'),'')::numeric,0) else 0 end,nullif(trim(r->>'explanation'),''));
    n:=n+1;
  end loop;
  insert into import_batches(uploaded_by,file_name,row_count) values(auth.uid(),p_file,n);
  return jsonb_build_object('inserted',n,'skipped',skipped);
end $$;

revoke all on function check_practice_answer(uuid,text), admin_import_questions(jsonb,text) from public, anon;
grant execute on function check_practice_answer(uuid,text), admin_import_questions(jsonb,text) to authenticated;
