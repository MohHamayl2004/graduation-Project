# NIPRAS study map

[Watch the headed Chrome journey](journey.webm) · [Curriculum sources and setup](../learning-map.md)

![Illustrated study carousel](subjects.png)

| Journey | Screenshots |
| --- | --- |
| Choose a start | [From zero](from-zero.png) · [Lesson and topic](starting-point.png) |
| Optional placement | [Questions](assessment.png) · [Feedback](feedback.png) |
| Two subjects | [Shared schedule](schedule.png) · [Book progress](reading-progress.png) · [After editing and refreshing](restored.png) |
| Coverage | [شرعي](sharia.png) · [Semester](semester.png) · [Unavailable outline](no-coverage.png) |
| Phone emulation | [Carousel](phone.png) · [Configuration](phone-configuration.png) |

## What changed

- `src/pages/StudyPlan/` contains the page in `index.jsx`, the animated track in `Arc.jsx` and `arc.css`, original SVGs in `SubjectArt.jsx`, and setup and progress in `CourseDialog.jsx`, `course.js` and `courses.css`. The track uses requestAnimationFrame and transforms without a new runtime dependency.
- `src/hooks/useLearning.js` connects the authenticated page to the learning API.
- `shared/learningMap.js` and `shared/studyMapBooks.js` define the versioned outlines, coverage and shared weekly schedule.
- `backend/controllers/authController.js` removes a redundant four-stream restriction. `backend/routes/learningRoutes.js` and `backend/services/learningMapPlan.js` validate and save owner-scoped configurations, grade prerequisite answers and build tasks.
- `backend/tests/learningMapPlan.test.js`, `scripts/study-plan-fixture.mjs` and `scripts/study-plan-journey.mjs` cover the API, database and browser journey.
- `docs/learning-map.md` lists coverage and sources. This directory contains the demo artifacts.

## Verification

The production build succeeded. Frontend tests passed 201/201 and browser regressions passed 18/18. The backend standard run passed 117 and skipped seven conditional tests. All six database cases passed separately against disposable MongoDB instances. The unrelated local FAISS case remained skipped.

The headed journey checked RTL motion, hover freeze and lift, resumption, both start modes, optional assessment and skipping, revision, shared time limits, editing, reading progress, reload, a fresh browser context, account isolation, partial coverage, touch and reduced motion. The 1440 × 930 recording covers the desktop flow. Chrome decoded the saved WebM. Phone captures use touch emulation. The fixture injects test sessions, so the recording does not include a password or sign-in flow.

To reproduce, install the repository and backend dependencies, then install `mongodb-memory-server@12.0.0` under `.local/refactor-tools`. Place a compatible MongoDB executable in `.local/mongo-cache` using the package's cached filename format, for example `mongod-x64-win32-8.3.16.exe`. Set `CHROME_PATH` to the Chrome executable and run `node scripts/study-plan-journey.mjs` from the project root. The script replaces the demo captures after a successful run. It blocks external browser requests. Live ministry downloads are outside this test.

## Limits

The former empty شرعي result came from a missing stream mapping and incomplete book outlines. Its four plans use book contents. Interactive lessons and placement are unavailable there. Only supported scientific mathematics starts have a reviewed prerequisite bank. Topic links open the corresponding unit lesson. The weekly schedule can be renewed from the time settings. No physical-device frame rate or production deployment was tested.
