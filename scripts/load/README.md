# Local API load tests

Run the suite from the repository root with the normal backend dependencies installed. It uses a local MongoDB executable and k6. The fixture reads a cached MongoDB executable from `.local/refactor-tools/mongodb-binaries` or the path in `MONGOMS_SYSTEM_BINARY`. It loads `mongodb-memory-server` from the existing `.local/refactor-tools` install or from an absolute module path in `NIPRAS_MONGOMS_MODULE`. Set `NIPRAS_K6_PATH` if k6 is installed somewhere other than the workspace's cached Windows path or the Unix `PATH`.

```text
node scripts/load/api.mjs login
node scripts/load/api.mjs normal
node scripts/load/api.mjs all
```

- `login` starts a fresh MongoDB replica set and API process at each level. It checks real login responses and records successful and rate-limited request latencies separately. Each accepted login runs in the normal application with the existing cost and authentication policy.
- `normal` runs paced traffic across account, billing, progress, study plans, book reads and writes, mathematics, and video listings. Each virtual user has a distinct synthetic account and uses a session signed before timing. The API verifies the session on each request. Setup checks that a second student receives 404 on another student's tutor chat.
- The normal run includes a paced soak, a recovery check, and a separate tutor test using a synthetic loopback model service. The tutor report measures time to response headers and time to the completed response. Model timings do not include inference.

`NIPRAS_LOAD_VUS` is an increasing list of up to eight concurrency levels, each at most 100. The default is `1,10,25,50,100`. Set `NIPRAS_LOAD_STAGE_SECONDS` from 2 to 30 to change the five-second default. Set `NIPRAS_LOAD_SOAK_SECONDS` from 5 to 90 to change the 75-second default. A failure threshold or deadline stops an unsafe phase.

The fixture binds MongoDB, Express and the fake model to `127.0.0.1`. It sets fresh test credentials, blocks external application fetches, and disables k6 telemetry and HTTP redirects. Run the tests without other benchmarks on the same machine. k6 and the API run in separate processes and share the host's CPU and memory bandwidth.

Reports are written under `.local/load-testing/`. They contain latency and response counts, backend CPU/RSS and event-loop delay, and aggregate MongoDB operation and connection counts. The per-phase fixture inputs are deleted after each run. Reports exclude credentials, tokens, response bodies and student information.
