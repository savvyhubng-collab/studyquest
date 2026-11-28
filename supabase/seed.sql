-- Optional starter data so the app works on first run. Replace with real schools and curriculum topics.
insert into schools (name, state, lga) values ('Sample Government Secondary School', 'Lagos', 'Alimosho');
insert into subjects (name) values ('Mathematics');

do $$
declare s uuid; t uuid; q uuid;
begin
  select id into s from subjects where name = 'Mathematics';
  insert into topics (subject_id, class_level, term, title) values (s, 'SS1', 1, 'Simple equations') returning id into t;

  insert into questions (topic_id, body, options, status) values
    (t, 'Solve: 2x + 6 = 14', '[{"id":"a","text":"x = 3"},{"id":"b","text":"x = 4"},{"id":"c","text":"x = 5"},{"id":"d","text":"x = 10"}]', 'published') returning id into q;
  insert into question_answers values (q, 'b', '2x = 14 - 6 = 8, so x = 4.');

  insert into questions (topic_id, body, options, status) values
    (t, 'If 3y = 21, what is y?', '[{"id":"a","text":"7"},{"id":"b","text":"18"},{"id":"c","text":"24"},{"id":"d","text":"63"}]', 'published') returning id into q;
  insert into question_answers values (q, 'a', 'Divide both sides by 3: y = 7.');

  insert into questions (topic_id, body, options, status) values
    (t, 'Solve: x - 9 = 5', '[{"id":"a","text":"x = -4"},{"id":"b","text":"x = 4"},{"id":"c","text":"x = 14"},{"id":"d","text":"x = 45"}]', 'published') returning id into q;
  insert into question_answers values (q, 'c', 'Add 9 to both sides: x = 14.');
end $$;
