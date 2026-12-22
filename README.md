# Manthana

A classroom website for one teacher and any number of subjects. *Manthana* is Sanskrit for churning: students work on an idea instead of listening to it.

| You want to | Use | Does the job of |
|---|---|---|
| Give a test, any time or between set times | Test or quiz: 8 question types, time limit, random question sets, attempts | Quizizz, Socrative |
| Teach with a video | Video with questions: it stops and asks, no skipping ahead | Edpuzzle |
| Let students explore | Simulation with guiding questions (your virtual labs, PhET, GeoGebra) | PhET with POGIL |
| Collect ideas | Idea board with votes, names hidden from classmates | Padlet |
| Build recall | Flashcards | Quizlet |
| Ask the whole class now | Live class: polls, word cloud, muddiest point, one-minute paper, vote–discuss–vote again, points game, "I am lost" button | Mentimeter, Kahoot |
| Run the room | Random student, groups (random or mixed), think-pair-share timer | |
| Know if they are learning | Class verdict, what to teach again, sure-but-wrong answers, outcomes, students to talk to, CO attainment | |

## Set up (once)

1. **Database.** Supabase project → SQL Editor → new tab → paste `database/setup.sql` → Run, after putting your own login in its last lines. It only adds tables and functions whose names start with `mt_`, and it is safe to run again.
2. **Site.** In `config.js` fill in `supabaseUrl` and `supabaseKey` (Project Settings → API; the *publishable* or *anon* key, never the service key). While these are empty the site is a preview with a made-up class.
3. **Hosting.** GitHub Pages (Settings → Pages → Deploy from branch → `main`), or Cloudflare Pages with no build command.

Teacher logins are accounts that already exist in the Supabase project. To add another teacher, create the account in Authentication → Users, then run:

```sql
insert into mt_teachers(uid, name) select id, 'Their name' from auth.users where email = 'their@email';
```

## How marks stay honest

Answer keys and marking stay on the server. A student's browser receives an answer only when your setting allows it. PINs are stored hashed, and five wrong tries lock that USN for ten minutes. Leaving the page during a test is counted and shown to you; it is not proof of copying. For marks that count, run the test in the room.

## Limits

- The sample activities, with their answers, are in this public repository. Use them for practice. Write fresh questions for marks: those stay in your database.
- Simulation pages must allow being shown inside another site. A link to open them in a new tab is always there.
- YouTube videos must be Public or Unlisted and allow embedding. Google Drive videos cannot be paused by another site, so they do not work here.
- Pictures are stored in the database, shrunk to 900 pixels.

`js/qrcode.js` is by Kazuhiko Arase, MIT licence.
