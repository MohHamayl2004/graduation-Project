# Feature test matrix

| Feature | Evidence | Scope limit |
| --- | --- | --- |
| Landing, login, signup | Production Playwright at desktop, tablet, and phone. It checks Arabic direction, headings and document overflow. Axe checks the three phone pages. Real local signup and browser login use Express with a disposable MongoDB replica set. | Signup form submission is covered through the real API and separate UI checks. |
| Sessions and subscription | Playwright redirects anonymous, invalid-session, expired-subscription and unauthorised admin navigation. MongoDB suites cover login, identity, inactive users, demo billing, coupons, renewal, admin roles and persistence. | No real payment. |
| Student dashboard, analysis and progress | Playwright route loads and outage states. Node tests cover empty, populated, stale and error rendering. | No production data. |
| Study planning | Node schedule tests and real MongoDB checks for creation, retries, edits, snapshots, ownership and older records. | Browser smoke uses an API error fixture. |
| Interactive textbook | Chrome fixture exercises Arabic math, page turns, keyboard, pointer, hints, solution steps, zoom, resizing and answer submission. MongoDB integration covers position and the verified exercise. | Physics book has a route smoke test and application tests for circuits. Each production experiment needs a dedicated full journey. |
| Video and quizzes | Real hosted video in Playwright with failure-injected YouTube, pause, answer, resume and route transitions. Node tests cover quiz attempts, automatic pausing, reading progress and assessment placement. | YouTube availability and full video-generation pipeline need their external assets and services. |
| Tutor and model | Automated protocol tests cover streaming, authoritative state, timeout, refusal, owner limits and disconnect. RAG adapter mocks cover model configuration and health. A real loopback Ollama stream reached the adapter with Qwen 3.5 0.8B. | The local model’s arithmetic answer was wrong. Live RAG/FAISS, course-book coverage and quality of the configured 9B model remain unverified. |
| 3D teacher | Chrome loaded real GLB models and checked animation, IK, lip sync and resource ownership. Node tests cover gesture playback and teacher voice and navigation policies. | Prolonged hardware GPU, real microphone/TTS providers and complete settings scenarios remain unmeasured. |
| Sign language | Motion/gesture tests check the implemented animation and avatar policies. | No live sign language recognition check. |
| File materials | Express/Multer integration covers owned download and disposable file fixtures. Browser checks material outage UI. | Existing production storage and credentials were outside scope. |
