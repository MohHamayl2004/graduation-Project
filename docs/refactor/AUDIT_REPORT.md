# NIPRAS audit report

The local refactor covers authenticated material downloads, tutor cancellation, consistent persisted study plans, Arabic browser usability, and dependency security. The root quality command and the separate MongoDB suites passed. The main bundle fell from 1,752.93 to 500.55 kB, and the static import cycle count fell from one to zero.

| Report | Scope |
| --- | --- |
| [Architecture map](ARCHITECTURE_MAP.md) | UI routes, API resources, storage and model boundaries |
| [Bug report](BUG_REPORT.md) and [refactor report](REFACTOR_REPORT.md) | Confirmed defects and reviewed changes |
| [Removed code](REMOVED_CODE.md) | Removed implementation and dependencies |
| [Test report](TEST_REPORT.md) and [feature matrix](FEATURE_TEST_MATRIX.md) | Real and mocked evidence |
| [Security report](SECURITY_REPORT.md) and [performance report](PERFORMANCE_REPORT.md) | Secret and advisory scans, benchmark results |
| [Agent progress](AGENT_PROGRESS.md) and [remaining issues](REMAINING_ISSUES.md) | Ownership, skipped checks and outstanding limitations |

## Backend and Python review

| Severity | Finding | Change and evidence |
| --- | --- | --- |
| High | `backend/app.js` mounted uploaded material bytes outside account checks. `backend/middleware/uploadMiddleware.js` also used the filename extension supplied by the client. | The existing `/uploads/:filename` URL now applies feature authentication, checks ownership against `Material` before serving, and delivers private, attachment-only responses with `nosniff`. New uploads use extensions from the existing MIME allowlist. `backend/tests/materials.test.js` covers the real app route guard, owner and non-owner cases with a fake lookup, and byte-for-byte preservation of a disposable legacy file. |
| Medium | `backend/middleware/uploadMiddleware.js` assumed the storage directory already existed. It was absent in this checkout. | Valid uploads now create the directory as needed. The multipart test uses a fresh directory, confirms the persisted bytes and confirms repeated uploads use different files. |
| Medium | `backend/routes/studyPlanRoutes.js` stripped an empty mastery snapshot when returning a just-generated Mongoose document. Subsequent reads returned the empty object from MongoDB. | DTO conversion now preserves empty objects. Isolated Mongo reproduced the field mismatch before the change. The post-change test asserts identical initial, loaded and idempotent retry snapshots. |
| Medium | `backend/controllers/tutorController.js` registered disconnect handling after the model opened. Disconnects during upstream startup worked only after the timeout, and startup timeouts returned HTTP 500. | Handle disconnects before opening the stream, persist interruption or timeout, and return a JSON 504 with `AI_TIMEOUT` before stream headers. Both added route tests failed before the fix and passed after it. They use real loopback HTTP and a fake model/chat store. Existing mid-stream tests still pass. |
| Medium | `backend/middleware/errorMiddleware.js` returned HTTP 500 for malformed or oversized JSON. | Malformed JSON now returns 400 and oversized requests return 413 with sanitized API responses. Confirmed both original 500 responses and both fixed responses with Supertest. |
| Medium | `scripts/server/rag-qwen-adapter.py` read the default secret file even with an environment key, ignored the configured model, and considered any successful inventory response sufficient. | The adapter uses an environment key and model when supplied, and health looks for the configured model in the inventory. Four mocked tests cover environment precedence, model selection, and inventory failures. The current AI gitlink and FAISS assets were unavailable for live verification. |

## Isolated database checks

The audit harness ran five existing database suites against a disposable single-member MongoDB replica set bound to `127.0.0.1`. It generated a fresh randomized database name for each run and stopped the instance in `finally`. The book suite independently matches its explicit test database prefix before dropping that database. The shared helper checks `NODE_ENV=test` and a database name containing `test`, then clears every connected collection. It does not verify an isolated host or a unique database name. Keep destructive cleanup restricted to disposable test fixtures. No production database was contacted.

The five database suites cover registration and login, billing and roles, coupons, saved book progress, and study-plan generation. They reported eight passing tests including registration subtests after the mastery fix. The baseline had one failing suite. The Python suite reported 18 passes, with four tests against fake Python RAG service modules. Database integration results and mocked AI results measure different runtime boundaries.

After the Mongoose 9.13.4 dependency update, the main backend suite passed 100 tests and skipped the five database-gated suites. The separate loopback run passed all five database suites. Production find-and-update queries now select the updated document with `returnDocument: "after"`, and the database run emitted no `new: true` deprecation warnings.

## Open backend and AI observations

- The upload MIME allowlist is a declared-type filter. The stored attachment bytes are preserved. Content signature verification and malware scanning were outside the exercised flow.
- Tutor and speech locks and authentication rate limits use process-local state. Multi-instance coordination was outside the current running topology and test scope.
- Administrator reports load students and completed payments before aggregation. No realistic production-size fixture or Mongo query plan was available to justify redesigning this path.
- The RAG adapter still targets the documented private loopback vLLM service. The direct Qwen tests validate streaming, cancellation and safe error handling against fakes. Arabic question relevance and textbook grounding require the real index, its metadata, authoritative textbook coverage and a service instance.
