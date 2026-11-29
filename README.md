# StudyQuest

Gamified CBT practice for secondary school students. React + Vite + Tailwind + Supabase.

## Run it

1. Create a project at supabase.com.
2. On a new project only, run `supabase/schema.sql` once. Then apply `002_import_and_mocks.sql` through `008_topic_learning_intro.sql` in numeric order, followed optionally by `seed.sql`. On an existing project, never replay an older stage alone: later migrations replace some function bodies.
3. Authentication > Providers > Email: turn **off** "Confirm email" (required for username accounts, which have no inbox).
4. Copy `.env.example` to `.env` and paste your Project URL and anon key (Settings > API). Variable names must remain `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`; database connection strings are server-side tooling only. Set `VITE_STUDENT_EMAIL_DOMAIN` to a domain you control (see below).
5. `npm install` then `npm run dev`.
6. Sign up in the app, then make yourself admin (last lines of `schema.sql`).

## What works

- Signup with nickname, school and class level; login
- Topics by class level, 10-question quizzes, server-side scoring and review
- XP (10 first correct, 2 repeat), 200 XP daily cap, streaks, levels and tiers
- Global student leaderboard (nickname, school, XP) and school leaderboard
- Admin: add schools, subjects, topics and questions; publish or unpublish

## Dashboard, badges and levels

- Home matches the dashboard design: hero, level and streak, total points, subject mastery tiles, recent activity, top learners, bottom nav with a centre Play button ("Continue your quest" opens the topic with the lowest mastery).
- Levels are flat: 1,000 XP each. Titles are in `LEVEL_TITLES` (`src/auth.jsx`); Level 3 is "Rising Scholar".
- 16 badges live in the `badges` table (seeded in `003`), awarded inside the scoring function, each with bonus XP that ignores the daily cap. Edit or add badges by changing that table.
- Settings lets students change nickname, avatar, school and class (`update_my_profile`).
- Illustrations: drop `hero.webp` and `avatars/a1..a8` into `src/assets` (see `src/assets/README.md`). Until then the app shows icons and initials.

## Signup without email (usernames)

- Signup defaults to a **username**; students can switch to email. A username becomes the login email `username@VITE_STUDENT_EMAIL_DOMAIN` behind the scenes (nothing is ever sent to it). Login accepts a username or an email.
- Use a real domain you control. If Supabase answers "email address is invalid", the domain was rejected: try another domain you own.
- There is no email reset for username accounts. Admins reset passwords in Admin > Team (`admin_reset_password`). **Test this once on your project**: it writes a bcrypt hash directly into `auth.users`.
- Usernames are private. Only the nickname shows publicly.

## Question images and maths

- Writers upload a picture in Admin > Questions. It is shrunk to 800 px and compressed in the browser (max 300 KB), stored in the public `question-images` bucket, and needs alt text.
- Saved topics also save their pictures on the device (IndexedDB) for offline use.
- Maths uses KaTeX: `$x^2+3x$` inline, `$$\frac{a}{b}$$` display, `\$` for a real dollar sign. Works in questions, options and explanations, with a live preview in the editor. KaTeX loads only when a question has maths.
- CSV: optional `topic_summary`, `learning_objectives`, and `key_points` populate the lesson shown before a quiz. Separate list items with `|`. Optional `image_url` (an uploaded question picture) and `image_alt` are also supported.

## Reviewer workflow

- Roles: student, **contributor** (writes drafts), **reviewer** (approves and also writes), **admin** (everything). Admins assign roles in Admin > Team by email (the person must have signed up first).
- Flow: draft > "Send for review" (pending) > reviewer **approves and publishes**, or **sends back** with a required note (the writer sees it and edits the draft). Reviewers can also unpublish a wrong question with a note.
- Reviewers and contributors cannot approve their own questions. Admins can (so a solo admin can still publish), via "Publish now".
- CSV imports land in the review queue (`pending`). Only admins can publish directly from CSV or create new subjects/topics through import.
- The review queue is served by `review_queue()` so reviewers see the answer key without direct table access.

## CSV import and mock exams

- Admin > Import: upload a CSV (see `supabase/sample-questions.csv` or download the template in the app). Rows are validated in the browser first; subjects and topics are created if missing; duplicates are skipped; rows land as draft unless `status` says otherwise.
- Mock exams: a "Timed mock exam" button on each subject. 1 minute per question, up to 20 mixed questions for the class level. The server records the start time; answers sent more than 60 seconds after time is up are scored but earn no XP. 70% or more earns a 20 XP bonus. Mocks need internet.

## Offline

- Topic list and any topic you open are cached on the device; "Save topics for offline" downloads a whole class level.
- Quizzes taken offline are queued, then scored by the server when the phone reconnects (answers never leave the server).
- The app shell works offline inside the Capacitor app. On the plain web, add a service worker (vite-plugin-pwa) if you want that too.

## Android with Capacitor (when ready)

```
npm i @capacitor/core @capacitor/cli @capacitor/android
npx cap init StudyQuest com.yourname.studyquest --web-dir=dist
npm run build && npx cap add android && npx cap sync
npx cap open android
```

## Next layers

CSV bulk import, offline question cache, timed mock exams, badges, reviewer workflow,
leaderboard caching (materialized views), email-free signup for students without email.

