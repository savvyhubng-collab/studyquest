# StudyQuest: Project Handover

Audience: a coding agent (Codex or Claude Code) continuing this project.
Tip: copy this file to `CLAUDE.md` or `AGENTS.md` in the repo root so the agent loads it automatically.
App name "StudyQuest" is a placeholder (single constant: `APP_NAME` in `src/lib/constants.js`).

---

## 1. What this is

A free, gamified CBT (computer-based test) practice app for **Nigerian public secondary school students** (JSS1 to SS3), with an **admin question bank**. Students self-sign-up (individuals, not school-managed), practise curriculum-based questions, earn XP, level up, keep streaks, take timed mock exams, and compete on a **global leaderboard** that shows nickname, school and XP. No payments.

Owner: a product designer and design engineer (comfortable with React, Vite, Tailwind, Capacitor, Supabase concepts). Communication preference: direct, structured, actionable. The owner has asked to review plans before big builds, so for large changes, state the plan first and ask. The owner will share a **student dashboard UI design** (not yet received). See section 9.

## 2. Product decisions already made (do not relitigate)

- B2C: individual students self-sign-up. Students pick their school from an **admin-managed list** (admins add schools; no free-text schools).
- Aimed at public schools. Questions follow the **government-approved curriculum** (Class level > Subject > Term > Topic).
- **Supabase** backend (not Firebase). **Web app (React) wrapped with Capacitor** for mobile, not native.
- **Global leaderboard**: everyone sees the leading students and their school. Public screens show **nicknames only** (students are minors; NDPR/NDPA applies).
- **Free, no payments.** (Paystack/Cloudinary from the owner's usual stack are intentionally unused.)
- Questions are **repeatable**; XP rewards the first correct answer most.
- **Daily XP cap** so students cannot grind.
- "More layers added later": the architecture should stay extensible.

## 3. Stack and how to run

React 18, Vite 5, Tailwind CSS v4 (`@tailwindcss/vite`, tokens in `@theme` inside `src/index.css`), react-router-dom 6, `@supabase/supabase-js` 2. No TypeScript, no test runner yet.

```
npm install
cp .env.example .env     # VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY
npm run dev
npm run build            # passes as of the last change
```

Supabase setup, in this order, in the SQL Editor:
1. `supabase/schema.sql`
2. `supabase/002_import_and_mocks.sql` (shared scorer, mocks, CSV import)
3. `supabase/003_dashboard_badges.sql` (badges, activity log, dashboard/profile RPCs, flat levels; safe to re-run)
4. `supabase/004_reviewer_workflow.sql` (roles contributor/reviewer, review workflow, team admin, import changes; safe to re-run)
5. `supabase/005_images_signup.sql` (image_alt + storage bucket and policies, get_quiz/start_mock/review_queue/import updated, admin_reset_password; safe to re-run)
6. `supabase/seed.sql` (optional: 1 sample school, 1 subject, 1 topic, 3 questions)
7. Authentication > Providers > Email: turn **off** "Confirm email" (needed for username accounts). Set `VITE_STUDENT_EMAIL_DOMAIN` in `.env`.
8. Sign up in the app, then make yourself admin:
   `update profiles set role = 'admin' where id = (select id from auth.users where email = 'YOU@EXAMPLE.COM');`

## 4. Repository map

```
index.html, vite.config.js, package.json, .env.example, README.md, HANDOVER.md
supabase/
  schema.sql                  tables, RLS, triggers, views, get_quiz (original submit_attempt is replaced later)
  002_import_and_mocks.sql    _score (first version), submit_attempt, start_mock, submit_mock, admin_import_questions
  003_dashboard_badges.sql    avatar column, activity_log, badges/user_badges, _mastery, _badge_metrics,
                              _score (FINAL version), my_dashboard, my_badges, update_my_profile, leaderboard views
  004_reviewer_workflow.sql   status draft|pending|published, review columns, staff RLS, review RPCs, team RPCs, staff import
  005_images_signup.sql       image_alt, question-images bucket + policies, image-aware RPCs, admin_reset_password
  seed.sql, sample-questions.csv
src/
  main.jsx                    BrowserRouter > AuthProvider > App
  App.jsx                     shell, offline + sync banners, routes, bottom nav (hidden on /quiz and /mock)
  auth.jsx                    AuthProvider (session, profile, stats, synced), flat level helpers, LEVEL_TITLES
  index.css                   design tokens (@theme) + all component classes
  assets/                     README.md; drop hero.* and avatars/a1..a8 here (optional, graceful fallback)
  components/Avatar.jsx       preset avatar (image if present, else coloured initial)
  components/LevelShield.jsx  level badge SVG
  lib/supabase.js, constants.js (CLASS_LEVELS, APP_NAME, AVATARS), offline.js, csv.js, time.js,
  lib/login.js (username <-> synthetic email), lib/image.js (compress + upload), lib/imgcache.js (IndexedDB image cache)
  components/RichText.jsx (KaTeX maths, lazy), components/QImage.jsx
  pages/Auth, Dashboard (Home), Practice, Quiz, Mock, Results, Leaderboard, Badges,
        Settings, Activity, PlayNow (centre button redirect), Admin (tabs by role), ImportCsv
  pages/admin/Questions.jsx   write/edit/submit questions, filters, unpublish
  pages/admin/Review.jsx      review queue (approve and publish / send back with note)
  pages/admin/Team.jsx        assign roles by email
```

Routes: `/` dashboard, `/practice` (optional `?s=<subjectId>`), `/quiz/:id` (topic id), `/mock/:subject/:level`, `/leaderboard`, `/badges`, `/settings`, `/activity`, `/play`, `/admin`. Unauthenticated users see only the Auth screen.

## 5. Data model (Postgres)

- `schools(id, name, state, lga, active)` unique (name, lga)
- `profiles(id -> auth.users, display_name, school_id, class_level, role)` role in student | reviewer | admin. Created by trigger `handle_new_user` from signup metadata (`display_name`, `school_id`, `class_level`). The trigger also creates `user_stats`.
- `subjects(name unique)`, `topics(subject_id, class_level, term, title, sort_order)`
- `questions(topic_id, body, image_url, options jsonb [{id:'a',text}], difficulty, status draft|reviewed|published, created_by)`
- `question_answers(question_id, correct_id, explanation)`: **students cannot read this table** (admin-only RLS). This is the core anti-cheat design.
- `attempts(user_id, topic_id, score, total, xp_earned, kind practice|mock, subject_id, time_limit_sec, started_at, finished_at, submitted_at)`
- `attempt_answers`, `question_progress(user_id, question_id, times_correct)`, `user_stats(total_xp, current_streak, longest_streak, last_active_date)`, `xp_events` (append-only XP log), `import_batches`
- Views `leaderboard_students` (display_name, school, total_xp; top 100) and `leaderboard_schools` (school, state, total_xp, students). Plain views owned by the migration role, so they bypass RLS and expose only safe columns. Granted to `authenticated`.

### Functions (all `security definer`, `search_path = public`)

- `is_admin()`
- `get_quiz(p_topic, p_count)` returns published questions **without answers**
- `submit_attempt(p_topic, p_answers)` creates an attempt and calls `_score`
- `start_mock(p_subject, p_level, p_count=20)`: picks random published questions across the subject's topics for that class level, creates a `mock` attempt, time limit = 60s x question count. Returns `{attempt_id, time_limit_sec, questions}`.
- `submit_mock(p_attempt, p_answers)`: server-checks ownership and not-yet-finished; if later than limit + 60s, scores but awards **0 XP** (`late`)
- `_score(...)`: internal scorer (execute revoked from public/anon/authenticated). Writes `attempt_answers`, `question_progress`, `user_stats`, `xp_events`, returns `{score,total,xp,capped,bonus,late,streak,review[]}` where review includes `correct_id` and `explanation` (answers are only revealed after submission).
- `admin_import_questions(p_rows jsonb, p_file)`: admin-only; creates missing subject/topic, skips duplicate (same topic + body), inserts questions + answers, logs a batch; returns `{inserted, skipped}`.

### Rules encoded in SQL

- XP: **10** for the first-ever correct answer to a question, **2** for repeat correct answers. Mock exam: **+20** bonus for score >= 70% (not when late).
- **Daily XP cap 200**, day boundary in **Africa/Lagos** time.
- Streak: +1 if last active date was yesterday, reset to 1 if gap, unchanged if already active today.
- RLS: students can only read their own attempts, progress, stats, XP events and own profile; only admins write curriculum/questions/schools. **No insert/update policies exist on the progress tables**: they change only via the scoring functions.

## 6. Client behaviour worth knowing

- **Levels are flat: 1,000 XP each** (`level = floor(total_xp/1000)+1`, in `src/auth.jsx` and mirrored in SQL as `total_xp / 1000 + 1`). Titles come from `LEVEL_TITLES` (Level 3 = "Rising Scholar", per the owner's design); levels are computed, not stored. "Total Points" on the dashboard equals lifetime `total_xp`.
- Practice quiz: fetches a pool of up to 30 questions via `get_quiz`, shuffles client-side, shows 10, scores everything at the end (no per-question feedback).
- **Offline** (`lib/offline.js`, localStorage keys prefixed `sq:`): caches subjects/topics, per-topic question pools (`pool:<topicId>`), profile and stats (used only if the cached user id matches). "Save {level} topics for offline" prefetches pools. Offline quiz submissions go into a queue (`queue`); `AuthProvider` flushes it on login and on the `online` event, then shows a banner with scored totals. XP cap/streak therefore use **sync time**, not play time. Mocks need internet.
- Results screen (`Results.jsx`) shows level-up banner, XP progress bar, bonus/late/capped notes, per-question review. Header chip pulses on level change (respects reduced motion).
- Admin UI is gated client-side by `profile.role === 'admin'` **and** enforced by RLS/function checks.

## 7. Visual design system

Implements the owner's Figma dashboard (screenshot received): indigo/violet brand `#5a2efc` (deep `#3310a5`), lavender page `#f4f3fe`, soft pastel subject tiles (`#e3d4fc` `#e4fae1` `#c8defd` `#fee1c2`), gold star/trophy, orange flame, green XP `#0b9652`, Nunito font, rounded cards with soft shadows, bottom nav with raised centre Play button. Colours were sampled from the screenshot, so ask for the real Figma tokens and font names and adjust `@theme` in `src/index.css`. Icons are `lucide-react` placeholders; subject icons are chosen by subject name. **Illustrations (hero mascot, avatars a1..a8) are not included**: the owner exports them into `src/assets` (see its README). Layout is mobile-first (container max 42rem; admin 56rem); subject tiles scroll horizontally if there are more than fit.

## 8. Honest status and known gaps

The migrations have been executed against the live Supabase project and core backend flows were smoke-tested in November 2026. `schema.sql` is a one-time baseline; on an existing project, apply only later migrations in order and never replay an older stage by itself over newer functions.

Known issues and risks:
1. ~~Students cannot edit their profile~~ Fixed: Settings calls `update_my_profile` (validates nickname length, class level, avatar id, active school). There is still no profanity filter on nicknames.
2. `my_dashboard()` ranks all students on every call (window function over `user_stats`) and rank badges count rows on every score: fine for thousands of users, move to a cached/materialized ranking before large scale. Leaderboard views bypass RLS by design; Supabase's security advisor may warn. Consider `security_invoker` plus a definer function, or materialized views refreshed on a schedule (also needed for scale).
3. ~~Reviewer workflow not built~~ Implemented in `004` (see section 9b). Remaining: no reviewer comment history (only the latest `review_note`), no email/notification to writers, no per-subject reviewer assignment, no bulk approve.
4. No "Request my school" flow; only admins add schools.
5. Signup requires an email. Many students lack email: plan username+password or phone OTP (Supabase phone auth needs an SMS provider; consider a synthetic-email username scheme).
6. Mock exam answers are lost on refresh (server timer keeps running). Persist in sessionStorage.
7. No question image upload (admin only edits `image_url` in DB). Use Supabase Storage.
8. No math/science rendering (plan: KaTeX), no rich text in questions or options.
9. No per-question feedback during practice (by design for anti-cheat); an optional `check_answer` RPC could add it for practice mode only.
10. `schema.sql` is the one-time baseline. `002` and later migrations are rerunnable, but always apply the complete ordered set so older function bodies cannot replace newer versions.
11. Execute rights were tightened in `003` (revoked from public/anon). If you add functions, revoke explicitly.
12. Deployment: SPA needs a fallback rewrite (Netlify `_redirects`: `/* /index.html 200`; Vercel rewrite). No service worker/PWA on plain web (Capacitor bundles the shell, so offline shell works only in the native app). Consider HashRouter or verify BrowserRouter deep links inside Capacitor.
13. No automated tests, no CI, no error monitoring, no rate limiting beyond the daily XP cap. Leaderboard only shows top 50 client-side; no pagination.
14. Capacitor is **not** installed or configured yet (commands are in README).
15. Edge cases: duplicate question ids in one submission are ignored; unpublished questions are skipped at scoring; `location.reload()` is used for "Try again".

## 9. Badges and dashboard (implemented, untested)

Implemented in `003_dashboard_badges.sql` and the new pages. Not yet run against a live database.

- **Badges** (16, seeded in `badges`): First Steps, On a Roll / Week Warrior / Unstoppable (3/7/30-day streak), Quiz Master / Brainiac / Genius (50/250/1,000 correct), Perfect Score (10+ questions, all right), Exam Ready (first mock), Exam Ace (mock >= 70%), Subject Master (80% mastery with 20+ questions in a subject), Rising Scholar / Achiever / Professor (levels 3/5/10), Top 100 / Top 10 (leaderboard rank). Each has `metric`, `target`, `xp_reward`. `_badge_metrics()` computes every metric; `_score()` awards badges after stats update, credits the XP (never capped, excluded from the daily-cap sum), logs activity, and returns `new_badges`, `badge_xp`, `total_xp`.
- **Mastery** per subject = published questions at the student's class level answered correctly at least once / all published questions (`_mastery`).
- **Dashboard RPC** `my_dashboard()`: rank, subjects with mastery, last 5 activities, top 3 plus the current student, and the suggested `next_topic` (lowest mastery). Cached in localStorage (`sq:dash`) for offline.
- **Activity log**: quiz/mock completions, badges, level-ups (the bell shows a red dot when there is activity newer than the last time `/activity` was opened).
- **Avatars**: preset ids `a1..a8` (`profiles.avatar`); no photo uploads.
- Unfinished design items: real illustrations, notification system beyond the activity feed, per-level artwork for the shield, desktop layout of the student app (currently a centred column).

## 9b. Reviewer workflow (implemented in 004, untested)

- Statuses: `draft` > `pending` > `published` (`reviewed` was removed and migrated to `pending`). Columns: `reviewed_by`, `reviewed_at`, `review_note`, `submitted_at`.
- Roles on `profiles.role`: student | contributor | reviewer | admin; helpers `is_staff()` (contributor+) and `is_reviewer()` (reviewer+).
- RLS: staff insert only `draft` rows they own; update only their own drafts; read their own questions and answers. Reviewers can read all questions but get answers only through `review_queue()`. Admin policies are unchanged (full access).
- RPCs: `submit_for_review(uuid[])`, `review_question(id, 'approve'|'return', note)` (blocks self-review unless admin; note required on return), `unpublish_question(id, note)`, `review_queue()`, `admin_set_role(email, role)` (cannot demote yourself), `admin_list_staff()`, `admin_import_questions` (staff; default status `pending`; non-admins cannot publish or create subjects/topics).
- UI: Admin tabs depend on role (contributor: Questions, Import; reviewer adds Review; admin adds Topics, Schools, Team). Review tab shows a pending count. Returned questions show the note on the writer's draft.

## 9c. Username signup, images, maths (implemented in 005, untested)

- **Username accounts**: no email needed. `lib/login.js` maps `username` to `username@VITE_STUDENT_EMAIL_DOMAIN` (default `students.studyquest.app`, a placeholder: set a domain you control). Requires "Confirm email" OFF. Supabase may reject domains with no valid mail setup ("email address is invalid"): if so, use a domain you own, or create users server-side with an Edge Function using the service role (not built). No self-service password reset: admins use Admin > Team > Reset password (`admin_reset_password` updates `auth.users.encrypted_password` with a bcrypt hash; verify it works on the live project, and consider a safer Edge Function using `auth.admin.updateUserById`).
- **Images**: Storage bucket `question-images` (public read, staff upload, admin delete); client compresses to <= 800px / <= 300 KB (webp, jpeg fallback). `questions.image_url` is constrained to that bucket's public URL pattern; `image_alt` is required in the UI. Images are cached in IndexedDB when topics are saved or opened so they work offline.
- **Maths**: `RichText` parses `$...$`, `$$...$$`, `\$` and renders with KaTeX loaded lazily (separate ~77 KB gzip chunk plus CSS/fonts). Used in quiz, mock, results, review queue and editor preview. Plain text keeps line breaks (`white-space: pre-wrap`).
- Limits: deleting a question does not delete its Storage file; no image cropping; no reuse library for pictures; maths has no visual equation editor (LaTeX syntax only); CSV cannot upload images, only reference ones already uploaded.

## 10. Roadmap after badges (suggested order)

1. Run and fix migrations (001, 002, 003); smoke test including badges, dashboard and settings; deploy preview (Netlify/Vercel) with Supabase env vars.
2. Username/phone signup option; nickname moderation.
3. Reviewer workflow and admin question editing (edit/delete, filter by topic/status, preview).
4. Question images (Storage) and KaTeX.
5. Capacitor Android build, app icon/splash, offline test on a low-end device.
6. Leaderboard scale (materialized views), term-based seasonal boards, school-vs-school weekly battles.
7. Exam-readiness score per subject; mastery stars per topic; adaptive repetition of missed questions.
8. Tests: Vitest for `lib/csv.js` and level helpers; pgTAP or scripted SQL tests for scoring, cap, streak, late mock, RLS.

## 11. Smoke-test checklist

1. Signup (nickname, school, class) creates `profiles` and `user_stats`; login/logout.
2. Student cannot `select` from `question_answers`, cannot update `user_stats`, cannot read another user's attempts.
3. Quiz: 10 questions, scoring correct, first-time XP 10 then 2 on repeat, review shows explanations.
4. Daily cap: after 200 XP/day further quizzes give 0 XP and show the capped note; streak increments on consecutive days.
5. Level-up banner and XP bar at 1,000 XP (L2) and 2,000 XP (L3).
6. Mock: timer, palette, auto-submit at 0, late submission (>60s) earns 0 XP, >=70% bonus, double-submit rejected.
7. Offline: open topic online, go offline, finish quiz, reconnect, banner shows scored XP.
8. Admin: add school/subject/topic/question; publish toggles visibility to students; CSV import (valid file, bad rows, duplicates, non-admin rejected).
9. Leaderboards show only nickname, avatar, school and XP.
10. Badges: first quiz awards First Steps (+25 XP), badge XP is not capped, results screen shows the new-badge card, Badges page shows progress for locked ones, activity feed lists the badge.
13. Username signup: create account with username only, log in with the username, wrong password error, duplicate username message, admin password reset then login with the new password, Settings shows the username.
14. Images and maths: upload a picture (alt text required, over-300KB rejected), preview shows maths, quiz shows picture and rendered maths, picture still appears offline after "Save topics for offline", non-staff cannot upload to the bucket, CSV row with a non-bucket image_url is rejected.
12. Reviewer workflow: contributor writes and submits; contributor cannot see others' drafts or any answer key; reviewer sees the queue, cannot approve own item, must add a note to send back; approved question appears for students; unpublish returns it to draft with the note; admin can set roles by email and cannot demote self; non-admin CSV import into an unknown topic fails with a clear message.
11. Levels: 1,000 XP crosses to Level 2 and logs "Reached Level 2"; Settings changes nickname/avatar/school/class and the dashboard updates.

## 12. Conventions to keep

- **Never send correct answers to the client before submission.** All XP/stat writes go through SQL functions; do not add client write policies to progress tables.
- Keep scoring logic in `_score` (single source of truth for practice and mock).
- Prefer small, composable components; reuse `Results.jsx`; keep CSS tokens in `@theme`.
- Design for low-end Android phones and weak data: small bundle, no heavy animation, respect `prefers-reduced-motion`.
- Public screens never show real names or other personal data.
- Update README and this file when schema or behaviour changes.
