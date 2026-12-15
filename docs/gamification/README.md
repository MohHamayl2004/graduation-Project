# NIPRAS learning path and study tools

[Subjects](subjects.png) · [Path](trail.png) · [Mobile](mobile.png) · [Video](watch.png) · [Quiz](passed.png) · [Focus](timer.png) · [Streak](streak.png) · [Progress](progress.png)

![The mathematics learning path](trail.png)

## Student workflow

Open **دروسي** at `/lectures`. The existing video and book library remains at `/library`. Choose the current subject, then a lesson. The study map's starting lesson controls which prerequisite gates apply. Earlier lessons remain available for review. A starting point does not award credit. Topic choices stay attached to their parent lesson and inform tutor recommendations. Gates apply at lesson level.

Use **سلسلة الدراسة** to set an activity goal, timezone, protection and an optional in-app reminder. Defaults are ten minutes and Asia/Hebron. Server time between consecutive activity signals is credited once across tabs. A gap over 30 seconds, the first signal, duplicate sequences, breaks and timer-only time earn nothing. Seven successful days can bridge one missed day. The missed day carries no credit. Reminder delivery requires the site to be open. No notification service was added.

**وقت المراجعة** shows actual study totals for today, seven days and 30 days by subject. The timer starts at 25/5/15 minutes with a long break every fourth completed focus period. The student can select 50 minutes or custom intervals, sound and automatic transitions. MongoDB stores the timer deadline and revision. After an extended absence the timer stops at the next ready phase to avoid manufacturing unattended sessions.

**متابعة التقدّم** includes streaks, XP, weekly time, recent attempts and revision links. A new weekly schedule skips passed lessons and adds review tasks for unsuccessful path assessments within the shared budget. After partial missed goals it prioritizes queues beginning with a review. Existing saved weeks retain their dates until regenerated. Ask the tutor «ماذا أدرس اليوم؟» or «كيف تقدّمي؟». Personal progress answers use a local, authenticated summary. The tutor excludes these private reports from subsequent external model history.

## Rules and data

- The authorized Arabic video and captions for متوسط التغيّر are served from `public/videos/lesson-20261117.*`. Watched intervals are merged, checked against elapsed server time and playback speed, and never credited for seeking. The default threshold is 90%. Playback position and completion are independent.
- The server checks practice and quiz answers against existing reviewed material. The default pass threshold is 70%. Set the optional backend environment variable `LEARNING_PATH_RULES` to valid JSON, for example `{"default":{"threshold":0.9,"pass":70},"math":{"pass":75},"math-u1-l2":{"pass":80}}`. Lesson overrides take precedence. Existing passes persist.
- Correct practice earns 5 XP once. A first pass earns 20. Improvement over the first score, a watched video with a passing quiz, and high scores on at least three items have separate one-time grants. A unit, three first passes in a local Monday–Sunday week and passing with a three-day streak can earn bonuses. A textbook-only reading cannot earn XP or mastery. Recent attempt details are bounded to 20 per lesson, alongside cumulative scores and the best mark. Attempt IDs deduplicate within that window. Reward keys remain unique after history rollover.
- The authenticated user determines ownership and branch. `StudyActivity` stores daily ledgers, settings and overlapping-session cursors. `FocusTimer` stores the timeline. Both use the student's unique MongoDB ID. `LearningPath` stores lesson evidence, coverage intervals, awards and badges with optimistic concurrency and a unique compound index on owner, stream and edition. Existing `MapPlan` documents use the same collection and schema.
- No destructive migration or historical backfill. New records initialize lazily. Before production use, ensure the model indexes exist, especially the unique learning path index and focus owner index if automatic indexing is disabled. Student deletion includes the new records. No production data was changed.

## Verification

The production build passed. The frontend suite passed 195 tests and the browser regression suite passed 18. Ten suites run against disposable replica-set databases passed 40 tests in total, including account flows, book persistence, activity, timer races, path gates, study plans and tutor isolation. The standard backend run passed 133 tests and skipped 11 conditional cases. The ten database cases ran separately. Local FAISS remained skipped. Counts overlap and should not be added together.

Run `node scripts/gamification-journey.mjs` using the [study fixture setup](../study-plan-demo/README.md). It uses local Vite, Express, MongoDB and Chrome. The script captures the verification code in a test callback and uses the real verification and login endpoints. It creates a scientific-stream account, configures a plan and uses the existing Arabic lesson at 2× speed with a one-minute test goal. The production default remains ten minutes. The browser checks an unsuccessful assessment, retry, unlock, timer recovery, streak, fresh login, progress and mobile layout. Set `NIPRAS_HEADLESS=1` for background Chrome. Captures contain only synthetic data.

## Coverage and limits

The [documented curriculum](../learning-map.md) is partial. The path currently maps one captioned video and uses the scientific mathematics Unit 1 choice bank where available. Some short banks reuse an item between practice and assessment. A single question cannot grant mastery. Subjects without graded material allow self-reported reading and active recall. Missing branches show the coverage gap. Estimates cover known video time only. Existing external study materials remain independently accessible. Activity telemetry can validate intervals and interactions but cannot establish attention or prevent a modified client from simulating interactions. Physical devices, external email delivery, production deployment and live model providers were outside this local run.

## Changed files

- Navigation and student surfaces — `src/routes/AppRoutes.jsx`, `src/components/layout/Sidebar.jsx`, `src/locales/ar/nav.json`, `src/companion/TutorCompanionContext.jsx`, and the `index.jsx` files in `src/pages/Lectures`, `Progress`, and `StudyPlan`.
- New student UI — `src/gamification/{StudyTools.jsx,Focus.jsx,tools.css,focus.css}` and `src/pages/LearningPath/{index.jsx,Trail.jsx,Lesson.jsx,Player.jsx,path.css}`.
- Backend — `backend/app.js`, `backend/models/MapPlan.js`, `backend/controllers/tutorController.js`, `backend/routes/{learningRoutes,activityRoutes,focusRoutes,pathRoutes}.js`, and `backend/services/{learningMapPlan,learningPath,studyActivity,studyInsights,focusTimer,deleteStudent}.js`.
- Checks and evidence — `backend/tests/{studyActivity,focusTimer,learningPath,pathRewards,studyInsights}.test.js`, `scripts/gamification-journey.mjs`, this folder and the refreshed project graph.
