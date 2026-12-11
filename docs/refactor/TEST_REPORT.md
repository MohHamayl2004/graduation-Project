# Verification report

The initial frontend suite passed 199 tests. The initial backend suite passed 94 and skipped five MongoDB suites by default. Removing the skip using a disposable MongoDB run reproduced one study-plan failure. The original Playwright build passed seven checks and failed the YouTube outage check.

The final validation runs are listed below. Fixture-backed coverage uses real browser or HTTP engines with synthetic upstream responses. The separate MongoDB run uses a disposable real replica set and distinct databases.

- The latest unit checks passed 199 frontend tests and 100 backend tests. The ordinary backend run skips the five MongoDB suites by design. The isolated runs passed all five suites, with eight reported tests including subtests.
- Playwright production smoke passed 11 checks, including student and admin routes, authentication and subscription redirects, the collapsed account menu, and hosted video playback. Separate targeted checks passed after adding fullscreen assertions. The book fixture passed four viewport sizes and three real pointer-drag checks.
- Node V8 coverage on loaded frontend/shared files went from 95.38% to 95.38% lines, 84.69% to 84.64% branches, and 86.25% to 86.25% functions. Backend loaded-file coverage went from 87.57% to 87.87% lines, 84.11% to 84.17% branches, and 78.41% to 79.46% functions. These figures exclude unopened files.
- `npm run quality` combines frontend, backend, Python, production build and Playwright checks.
- `node scripts/verify-lesson11-book.mjs` uses real Chrome and isolated UI fixtures for the interactive textbook.
- `node scripts/verify-character-engine.mjs` passed 15 Chrome checks on the actual avatar assets.
- Python test discovery passed 18 unit tests, including four with an isolated model endpoint double.
- Real local stack check passed HTTP signup, browser login, session restore after a refresh, authenticated book progress, and UI logout. The database contained a synthetic student and synthetic signing key.
- Real local Qwen 3.5 0.8B returned 33 tutor stream events in 6.36 seconds. Direct mode marked the response `NO_BOOK_RETRIEVAL`. The answer to the Arabic rate-of-change problem was incorrect, so this verifies transport only.
- FFprobe confirmed the local lesson video is 243.567 seconds long with 1280×720 H.264 video and AAC audio. Playwright loaded and played that asset.
- `.local/` contains raw baseline, browser capture, npm audit, duplicate, API and graph evidence.
