# Manthana

A classroom website for one teacher and any number of subjects. *Manthana* is Sanskrit for churning: students work on an idea instead of listening to it.

| You want to | Use | Does the job of |
|---|---|---|
| Give a test, any time or between set times | Test or quiz: 11 question types, time limit, random question sets, attempts | Quizizz, Socrative |
| Teach with a video | Video with questions: it stops and asks, no skipping ahead | Edpuzzle |
| Let students explore | Simulation with guiding questions (your virtual labs, PhET, GeoGebra) | PhET with POGIL |
| Collect ideas | Idea board with votes, names hidden from classmates | Padlet |
| Build recall | Flashcards | Quizlet |
| Ask the whole class now | Live class: polls, word cloud, muddiest point, one-minute paper, vote–discuss–vote again, points game, "I am lost" button | Mentimeter, Kahoot |
| Run the room | Random student, groups (random or mixed), think-pair-share timer | |
| Decide which activity fits the moment | The guide: when to use each one, when not to, what to prepare, and a complete example to start from | |
| Check a sketch, a classification or a solution | Label the diagram, Sort into groups, Find the mistake | |
| Teach judgement | Case with decisions, Predict–observe–explain, Take a side | |
| Let students teach each other | Peer review with your rubric, Students write the questions, Team task (PSIS) | Google Forms and shared documents |
| Hear from everyone in two minutes | Exit ticket | |
| Know if they are learning | Class verdict, what to teach again, sure-but-wrong answers, outcomes, students to talk to, CO attainment | |

## Question bank

Subject → **Question bank** keeps your questions, with topic and tags, for all your subjects. Import an Excel sheet (one question per row, columns found by their headings: Question, A, B, C, D, Answer, Marks, CO, Bloom, Topic, Tags), a Word file (numbered questions, options a) b) c); a bold or highlighted option, or an `Answer: b` line, marks the right one), or a CSV. **Collect from my activities** copies in what you have already written; repeats are skipped. Make a test from chosen questions, or use **From the question bank** in any test, with *Pick at random*. Tests keep their own copy, so changing the bank never changes a test. Files are read on your device. Pictures inside Word files are not imported.

## Set up (once)

1. **Database.** Supabase project → SQL Editor → new tab → paste `database/setup.sql` → Run, after putting your own login in its last lines. It only adds tables and functions whose names start with `mt_`, and it is safe to run again.
2. **Site.** In `config.js` fill in `supabaseUrl` and `supabaseKey` (Project Settings → API; the *publishable* or *anon* key, never the service key). While these are empty the site is a preview with a made-up class.
3. **Hosting.** GitHub Pages (Settings → Pages → Deploy from branch → `main`), or Cloudflare Pages with no build command.

Teacher logins are accounts that already exist in the Supabase project. To add another teacher, create the account in Authentication → Users, then run:

```sql
insert into mt_teachers(uid, name) select id, 'Their name' from auth.users where email = 'their@email';
```

## As an app

The site installs on Android, iPhone, Windows and Mac from the browser: use **Install app** at the top. New versions arrive by themselves. Without internet the app opens and flashcards already opened still work; everything else needs a connection.

## Deleting a class

Subject → Settings → *Delete this class for ever*. You must type its name. Activities, student work and live reports go with it, and so do students who are in none of your other classes. *Archive* hides a class and keeps everything.

## How marks stay honest

Answer keys and marking stay on the server. A student's browser receives an answer only when your setting allows it. PINs are stored hashed, and five wrong tries lock that USN for ten minutes. Leaving the page during a test is counted and shown to you; it is not proof of copying. For marks that count, run the test in the room.

## Limits

- The sample activities, with their answers, are in this public repository. Use them for practice. Write fresh questions for marks: those stay in your database.
- Simulation pages must allow being shown inside another site. A link to open them in a new tab is always there.
- YouTube videos must be Public or Unlisted and allow embedding. Google Drive videos cannot be paused by another site, so they do not work here.
- Pictures are stored in the database, shrunk to about 1000 pixels.

`js/qrcode.js` is by Kazuhiko Arase, MIT licence.
