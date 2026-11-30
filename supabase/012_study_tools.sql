-- Batch 4: student study tools (bookmarks and personal flashcards).
-- Apply after 011_daily_review.sql.

create table if not exists question_bookmarks (
  user_id uuid not null references profiles(id) on delete cascade,
  question_id uuid not null references questions(id) on delete cascade,
  note text,
  created_at timestamptz not null default now(),
  primary key (user_id, question_id),
  check (note is null or char_length(note) <= 500)
);

create table if not exists flashcards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  topic_id uuid references topics(id) on delete set null,
  front text not null check (char_length(trim(front)) between 1 and 300),
  back text not null check (char_length(trim(back)) between 1 and 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists question_bookmarks_user_created_idx on question_bookmarks(user_id, created_at desc);
create index if not exists flashcards_user_updated_idx on flashcards(user_id, updated_at desc);

alter table question_bookmarks enable row level security;
alter table flashcards enable row level security;

drop policy if exists "bookmarks own select" on question_bookmarks;
drop policy if exists "bookmarks own insert" on question_bookmarks;
drop policy if exists "bookmarks own update" on question_bookmarks;
drop policy if exists "bookmarks own delete" on question_bookmarks;
create policy "bookmarks own select" on question_bookmarks for select using (user_id = auth.uid());
create policy "bookmarks own insert" on question_bookmarks for insert with check (
  user_id = auth.uid() and exists (select 1 from questions q where q.id = question_id and q.status = 'published')
);
create policy "bookmarks own update" on question_bookmarks for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "bookmarks own delete" on question_bookmarks for delete using (user_id = auth.uid());

drop policy if exists "flashcards own select" on flashcards;
drop policy if exists "flashcards own insert" on flashcards;
drop policy if exists "flashcards own update" on flashcards;
drop policy if exists "flashcards own delete" on flashcards;
create policy "flashcards own select" on flashcards for select using (user_id = auth.uid());
create policy "flashcards own insert" on flashcards for insert with check (user_id = auth.uid());
create policy "flashcards own update" on flashcards for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "flashcards own delete" on flashcards for delete using (user_id = auth.uid());

grant select, insert, update, delete on question_bookmarks, flashcards to authenticated;