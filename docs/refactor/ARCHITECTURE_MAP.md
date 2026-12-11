# NIPRAS architecture and feature inventory

## System boundaries

```text
React / Vite → Express /api → Mongoose → MongoDB
                  │
                  ├─ Tutor → Qwen directly or the internal RAG service
                  ├─ Speech → Qwen ASR and configured text-to-speech provider
                  └─ Video assessment → content files, MongoDB, and Qwen grading

Offline scripts → reviewed curriculum, book assets, video, captions, sign motion
```

The browser sends bearer-authenticated requests to Express. Express owns authorization, data validation, grading, and persistence. Shared curriculum and scheduling code lives in `shared/`. `backend/server.js` handles startup, `backend/config/db.js` opens MongoDB, and `backend/app.js` wires routes and middleware. The API keeps MongoDB and provider credentials server-side.

## Frontend

React and Vite enter through `src/main.jsx` and `src/App.jsx`. `AuthContext` restores the bearer session from session storage, and `ProtectedRoute` gates paid and administrative routes. `src/services/api.js` handles API errors and chooses the public runtime address or local `/api` proxy. The application sets Arabic and RTL at the document level.

| Route group | Feature and entry point |
| --- | --- |
| `/`, `/login`, `/signup` | Public landing, session initiation and account registration. |
| `/dashboard`, `/analysis`, `/progress`, `/study-plan` | Student overview, uploaded-material listing, progress, assessments and editable study schedules. |
| `/lectures`, `/lectures/videos/:id`, `/interactive/:id`, `/quizzes` | Curriculum video catalog, stored video assessments, timed lesson checkpoints and quiz attempts. |
| `/lesson/:code`, `/lesson-slides`, `/math-unit/:code`, `/book/physics` | Math text and interactive exercises, lesson slides, unit learning and the physics reader. |
| `/ai-tutor` | Tutor chat history and streaming, math input, playback and model-source disclosures. |
| `/subscription`, `/subscription/checkout`, `/admin`, `/admin/coupons` | Subscription, demo checkout, administrative reporting and school discounts. |

`TutorCompanionContext` owns the lazy floating teacher and its page policy. `CharacterManager` and the browser character engine own the rigs, gestures and lip sync. Video pages can show their own teacher and suppress the floating instance. Playback uses packaged video, character and sign-motion assets where the feature supports them.

## Express and MongoDB

| Feature | HTTP surface | Main implementation and storage |
| --- | --- | --- |
| Student identity | `POST /api/auth/signup`, `POST /api/auth/login`, `GET /api/auth/me`, `PATCH /api/auth/me/avatar` | `backend/routes/authRoutes.js`, `backend/controllers/authController.js`, `backend/controllers/avatarController.js`, `backend/services/registrationService.js`, `User` and personal `Workspace`. The auth guard verifies the bearer token and reloads the current account to enforce role and account status. |
| Workspaces and schools | `GET /api/workspaces`, `POST /api/schools/join` | `backend/services/workspaceService.js` and the workspace/membership models. |
| Materials | `POST /api/materials/upload`, `GET /api/materials`, `GET /api/materials/:id`, `GET /uploads/:filename` | `backend/controllers/materialController.js`, `backend/middleware/uploadMiddleware.js`, `Material` metadata and bytes on local disk. |
| Subscriptions | `GET /api/billing`, `PATCH /api/billing/city`, `POST /api/billing/quote`, `POST /api/billing/demo-payment` | `backend/services/billingService.js`, `backend/routes/billingRoutes.js`, `User`, `Payment`, `SchoolCoupon`, and `shared/subscriptions.js`. The payment endpoint is for demo transactions. |
| Administration | `/api/admin/report`, `/api/admin/students.csv`, `/api/admin/students/:id/action`, `/api/admin/events`, `/api/admin/coupons` | `backend/routes/adminRoutes.js`, analytics, subscription and coupon services, `User`, `Payment`, `SchoolCoupon`, and `AdminEvent`. |
| Learning assessment and plans | `/api/study-plan/assessment`, `/api/study-plan/plans`, `/api/study-plan/plans/:id`, `/api/study-plan/plans/:id/generate` | `backend/routes/studyPlanRoutes.js`, `LearningAssessment`, `StudyPlan`, and `shared/studySchedule.js`. Plans carry an assessment and mastery snapshot and use a revision when edited or regenerated. |
| Progress and quizzes | `/api/progress/overview`, `/api/progress/checkpoints`, `/api/progress/quiz-results`, `/api/progress/mastery` | `backend/routes/progressRoutes.js`, `LessonResult`, `QuizResult`, curriculum and question sources in `backend/services/interactiveLessons.js` and `backend/services/quizBank.js`. |
| Interactive books and mathematics | `/api/lesson-books/:lessonId/progress`, `/api/lesson-books/:lessonId/attempts`, `/api/math-unit/lessons`, lesson detail/progress/attempts, and `/api/math-unit/assessment` | `backend/routes/lessonBooksRoutes.js`, `backend/routes/mathUnitRoutes.js`, `backend/services/mathUnitCurriculum.js`, `LessonBookProgress`. The server grades supported activities and records student progress. |
| Interactive video | `/api/lesson-videos`, `/api/lesson-videos/:video`, `/api/lesson-videos/:video/questions/:id` | `backend/routes/videoAssessmentRoutes.js` loads reviewed catalog JSON and stores attempts in `VideoAttempt`. The grading service uses reviewed options and delegates short-answer grading to the configured chat completion endpoint. |
| Tutor and speech | `/api/tutor/chats` and chat/message subroutes, `/api/tutor/speech`, `/api/tutor/speech/capabilities`, `/api/tutor/speech/transcribe` | `backend/controllers/tutorController.js` manages streamed responses and cancellation, `backend/services/tutorChatService.js` persists `AIChat`, and `backend/routes/speechRoutes.js` calls the configured speech providers. |

`backend/middleware/authMiddleware.js` and `backend/middleware/subscriptionMiddleware.js` enforce account and subscription access. The token service signs and encrypts session data. The application maps transport and domain failures to a common JSON response where headers permit it. Tutor streaming follows `docs/contracts/tutor-stream-v1.md` after headers are sent.

## AI services and curriculum artifacts

- `backend/config/aiService.js` selects the tutor transport. Direct mode sends OpenAI-compatible Qwen requests through `backend/services/qwenTutorClient.js`, bounds conversation history, and translates streaming text and animation metadata into tutor contract events. The direct mode declares that curriculum retrieval is unavailable.
- `backend/services/aiTutorClient.js` contacts the internal RAG service when configured. `scripts/server/rag-qwen-adapter.py` attaches a loopback vLLM/Qwen transport to the `rag` service and checks whether vLLM advertises the selected model. Its FAISS and retrieval implementation depends on the separate `Nipras_Ai_Models` gitlink and index artifacts.
- `scripts/inspect-curriculum-index.py` is a read-only inspection entry point for a recovered FAISS index and its metadata. Historical source material and embedding configuration are recorded in `docs/curriculum-rag-audit.md`. The current checkout has an uninitialized AI gitlink. OCR coverage, embedding/index consistency, citations, and grounding across Palestinian curriculum books remain unverified.
- `scripts/server/asr-service.py` decodes bounded audio with FFmpeg, serializes recognition, and calls local Qwen3-ASR. Express has Qwen ASR and Fish Speech or ElevenLabs TTS integration points under `backend/routes/speechRoutes.js`. Backend speech tests use fixtures or mocks for remote providers.
- Gemini tooling is used for development delegation through `scripts/delegate_gemini.py`. The reviewed student tutor and video grading paths use their configured Qwen/RAG or OpenAI-compatible endpoint. This audit did not verify a production Gemini inference path.
- Video generation is a separate offline pipeline. `scripts/generate-lesson-video.mjs` and `scripts/video/lessonVideo.js` create and validate a storyboard, speech, HTML, captions and rendered media. The live lesson-video API reads published plans and handles student attempts.
- `tools/sign-capture/extract.py` is an offline motion-capture utility for the character. Playback and sign availability depend on packaged motion plus the browser character implementation.

## Deployment and verification boundaries

`.github/workflows/pages.yml` builds and publishes the static frontend. The API and AI processes have independent runtime configuration. `docs/qwen-gpu-deployment.md` describes the historical GPU service arrangement. No complete local Compose stack was available. Backend verification used a disposable loopback MongoDB replica set and fake upstream AI services where applicable. Live GPU, paid speech, real student data, and real curriculum retrieval were outside those checks.
