# NIPRAS local benchmarks and visible student journeys

Run these PowerShell commands from the repository root.

| Command | Workload |
| --- | --- |
| `& tests/load/run.ps1 visual` | Four tiled headed Chromium windows with independent synthetic students, isolated sessions, live controls, and recorded journeys. |
| `& tests/load/run.ps1 all` | k6 login spikes, paced student API traffic, soak, recovery, and mock tutor streams. |
| `& tests/load/run.ps1 gradual` | Same login batches with 150 ms between attempt start times. |
| `& tests/load/run.ps1 normal` | Student API phases without login batches. |
| `& tests/load/run.ps1 browser` | Headless production-build student journeys and dashboard timing. |
| `& tests/load/run.ps1 capacity` | Intermediate stages from 100 to 200 VUs, higher stages if the budget holds, and a five-minute confirmation of the highest passing candidate. |
| `& tests/load/run.ps1 soak` | Thirty-minute normal workload at 100 VUs, with minute resource samples and five-minute latency windows. |
| `& tests/load/run.ps1 route-profile` | Separate V8, MongoDB command, execution-plan and response serialization diagnostic. |
| `& tests/load/run.ps1 school-login` | Independent student logins sharing one source address. |
| `& tests/load/run.ps1 failure-recovery` | Disposable MongoDB stop/restart and Express replacement. |
| `& tests/load/run.ps1 real-media` | Real-model and media readiness preflight. |
| `& tests/load/run.ps1 resilience` | Mock tutor queue, outage, incomplete stream, timeout, cancellation, recovery and persistence checks. |
| `& tests/load/run.ps1 local-model` | Optional OpenAI-compatible SSE benchmark for an explicitly configured local model or an authorized loopback SSH tunnel. |

Use project Node dependencies, Python with `psutil`, and the cached isolated tools in `.local/refactor-tools`. For another setup, set `NIPRAS_MONGOMS_MODULE` to the installed `mongodb-memory-server` package path, `MONGOMS_SYSTEM_BINARY` to a local MongoDB executable, and `NIPRAS_K6_PATH` to the k6 executable. Install Chrome or set `CHROME_PATH`. For Playwright Test and video recording, run:

```powershell
$version = node -p "require('./node_modules/playwright/package.json').version"
npm.cmd install --prefix tests/load/.local/visual-tools --ignore-scripts --no-audit --no-fund "@playwright/test@$version"
node tests/load/.local/visual-tools/node_modules/playwright/cli.js install ffmpeg
```

The visual runner prints its dashboard URL. Set `NIPRAS_VISUAL_MANUAL=1` to hold at the login screens until you click Start. Pause and Stop act between verified steps. Set `NIPRAS_VISUAL_THINK_MS`, `NIPRAS_VISUAL_TYPING_MS` and `NIPRAS_VISUAL_SLOWMO` to control pacing. Set `NIPRAS_VISUAL_JOURNEYS=extended` for a second group of four covering study-plan persistence, invalid credentials, quiz progress and expired-session recovery. Optional groups of six or eight require at least 8 GiB available at launch. Screenshot previews update on completed steps. Reports, videos, traces, screenshots and console/network attachments are under `tests/load/.local/visual-*`. The artifacts contain disposable synthetic session data and should stay local.

Use increasing `NIPRAS_LOAD_VUS` values up to 250, 2–30 seconds per stage with `NIPRAS_LOAD_STAGE_SECONDS`, and 5–240 seconds for the soak with `NIPRAS_LOAD_SOAK_SECONDS`. `NIPRAS_LOAD_SOAK_VUS` selects up to 100 previously passing VUs. `NIPRAS_LOAD_PROFILE` accepts `light`, `normal` and `heavy`. Light covers account, billing and progress reads. Normal adds plans, book writes and reads, math and video catalogs. Heavy adds a mock tutor request per iteration. Run the visual suite, headless browser timings and k6 sequentially.

In `capacity` mode, the default stage lasts 120 seconds and `NIPRAS_CAPACITY_CONFIRM_SECONDS` accepts 60–600 seconds. In `soak` mode, `NIPRAS_LOAD_SOAK_SECONDS` can reach 3600. The raw telemetry includes process RSS and heap, per-interval Express CPU and event-loop delay, MongoDB connections and slow-query counts. Summarize a completed run with `python tests/load/summarize-audit.py REPORT --host HOST_JSONL --telemetry SOAK_TELEMETRY_JSONL`, omitting `--telemetry` for shorter runs.

For optional model tests, supply `NIPRAS_MODEL_ORIGIN` as a numeric IPv4 loopback HTTP origin, `NIPRAS_MODEL_ID` as the served ID, and `NIPRAS_MODEL_KEY` if required. Measure the model separately from browser and API load. The model runner follows no redirects and sends a synthetic prompt.

The default snapshot is reused. To capture a later revision, set `NIPRAS_SNAPSHOT=refactor-final` before running. The launcher copies scoped code, assets and lockfiles and leaves local application dotenv files behind. Dependency directories are Windows junctions to the installed modules. Avoid concurrent dependency installs and record versions with comparative runs. A fresh local replica set and synthetic data are created per phase group and removed when the fixture stops. k6 uses disposable input files and removes them after the run. Raw traces and resource data remain on disk by design.

If a benchmark was interrupted, run `& tests/load/cleanup-inputs.ps1` to remove stale synthetic k6 input files after the run has stopped. Benchmark evidence and recordings remain available.
