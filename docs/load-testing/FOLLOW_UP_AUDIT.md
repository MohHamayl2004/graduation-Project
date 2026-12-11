# December 11 follow-up performance audit

This audit uses the December 11 application snapshot and normal k6 workload from the [baseline report](LOAD_TEST_REPORT.md). The application source SHA-256 is `AAC8C3523DA90B7F19224CD19294D0783B39794D4B32C01DA0D9ADC0ECCD74A9`. Each student has an independent fixture account and session. All measured traffic uses disposable local MongoDB and loopback application services.

## Acceptance criteria

- Offer the same eight-request workflow and 750 ms pacing used in the baseline. A stage passes when every covered route is below 500 ms p95, unexpected HTTP results are below 1%, and the fixture's per-account response checks pass. Record transport failures and interrupted iterations separately.
- Treat a stage as verified only for its observed duration. The 100-VU soak is a 30-minute stability measurement. Intermediate stages and any confirmation have their own durations and outcome.
- Report both accepted-login latency and login availability from one shared network. Retain the existing IP limiter and password cost.
- Verify the phone tutor controls with real Playwright taps. Preserve baseline failures, fixed traces and student progress checks.
- Report each timed model-backed service separately and require actual inference evidence before assigning throughput.

## 100-VU soak and recovery

| Measurement | December 11 warm soak | Follow-up soak |
|---|---:|---:|
| Duration at 100 VUs | 120 s | 1,800 s |
| HTTP 200 / unexpected responses | 73,728 / 0 | 954,904 / 0 |
| Requests/s | 609.16 | 530.15 |
| Request p50 / p95 / p99 | 49 / 186 / 228 ms | 88 / 152 / 203 ms |
| Worst covered route p95 | 224 ms | 180 ms |
| Express CPU, one logical core | 95.6% | 101.8% |
| Express event-loop p95 | 29.3 ms | 26.7 ms |
| Express RSS peak | 358 MiB | 355 MiB |
| MongoDB connections, start to finish | 102 to 102 | 21 to 102 |
| Recovery, one VU p95 | 11.8 ms | 14.2 ms |

The 30-minute run began on a fresh fixture. The older soak started warm, after the 250-VU stage. Throughput was 13.0% lower and request p95 was 18.2% lower in the new run. Identical application source was used, and the different warm-up conditions and duration limit attribution of those differences.

The successive five-minute p95 values were 216, 144, 143, 143, 146 and 146 ms. The first window reached 959 ms p99, and the largest event-loop delay across the run was 767 ms. Host CPU averaged 22.3% and peaked at 86.5%. At least 9.0 GiB of RAM remained available. MongoDB and k6 peaked at 447 and 335 MiB RSS respectively.

Express median RSS increased from 334 to 348 MiB between the first and last five completed one-minute samples. Median sampled heap used increased from 80.6 to 108.2 MiB. Peak RSS stayed within the previous warm soak's 358 MiB peak. This establishes the observed footprint over 30 minutes. A longer run with GC telemetry is required to classify the heap change. MongoDB recorded 2.98 million query operations and stabilized at 102 connections. Its isolated profiler recorded zero operations at or above 100 ms. Shorter operations still contributed to aggregate work. The five-minute windows use the k6 execution clock. [Grafana k6 execution documentation](https://grafana.com/docs/k6/latest/javascript-api/k6-execution/)

[k6 soak and recovery JSON](../../tests/load/.local/baseline/.local/load-testing/load-api-2026-12-11T17-42-34-498Z.json) · [One-minute application telemetry](../../tests/load/.local/baseline/.local/load-testing/load-api-2026-12-11T17-42-34-498Z-telemetry.jsonl) · [Host samples](../../tests/load/.local/soak-20261211-174234-350-host.jsonl) · [Derived comparison](../../tests/load/.local/soak-comparison.json)

## Intermediate API capacity

| VUs and duration | HTTP 200 / unexpected | Requests/s | p50 / p95 / p99 ms | Worst route p95 | Express CPU, one core | Event-loop p95 | Express peak RSS | Outcome |
|---|---:|---:|---|---|---:|---:|---:|---|
| 100, 60 s | 31,784 / 0 | 519.84 | 89 / 208 / 264 | Progress 259 ms | 94.7% | 34 ms | 346 MiB | Pass |
| 125, 60 s | 31,432 / 0 | 512.60 | 140 / 280 / 325 | Plans 323 ms | 99.0% | 46 ms | 355 MiB | Pass |
| 150, 60 s | 33,168 / 0 | 538.81 | 173 / 342 / 407 | Plans 407 ms | 101.4% | 58 ms | 360 MiB | Pass |
| 175, 60 s | 33,072 / 0 | 536.93 | 219 / 388 / 454 | Progress 449 ms | 104.0% | 69 ms | 369 MiB | Pass |
| 200, 60 s | 33,208 / 0 | 540.24 | 264 / 495 / 559 | Progress 556 ms | 102.9% | 84 ms | 370 MiB | Failed latency budget |
| 175, 300 s | 219,864 / 0 | 730.33 | 113 / 335 / 420 | Progress 409 ms | 105.7% | 59 ms | 373 MiB | Pass |
| 1, 60 s recovery | 616 / 0 | 10.26 | 3 / 10 / 11 | Book write 11 ms | 2.9% | 16 ms | 361 MiB | Pass |

**175 VUs is the highest verified sustainable level for five minutes** on this machine and workload. The tested local threshold lies between 175 and 200 VUs, with 176–199 untested. Only 100 VUs has 30-minute evidence. The baseline had 224 ms worst-route p95 at 100 VUs over 120 seconds and 753 ms at 250 VUs during its 5-second stress burst. The intermediate levels are new measurements. The runner skipped 225 and 250 after the 200-VU route exceeded budget. Production capacity remains unmeasured.

Across the 60-second stages, throughput stayed near 520–540 requests/s while event-loop p95 grew from 34 to 84 ms. The warm five-minute confirmation reached 730 requests/s with its own conditions and duration. At confirmation, host CPU averaged 20.1%, peaked at 57.8%, and at least 9.9 GiB of RAM remained available. MongoDB held at 102 connections from 125 VUs through recovery. No sampled connection-count growth accompanied increasing latency. The data supports prioritizing Express request-path work.

[Raw k6 capacity results](../../tests/load/.local/baseline/.local/load-testing/load-api-2026-12-11T18-14-36-703Z.json) · [Capacity host samples](../../tests/load/.local/capacity-20261211-181436-578-host.jsonl) · [Derived comparison](../../tests/load/.local/capacity-comparison.json)

## CPU and route attribution

The Express process and the overall host use different CPU denominators. The host has 14 logical processors. JavaScript callbacks in one Node worker share its event-loop thread, while the operating system can schedule other processes and worker-pool tasks on other processors. Use the V8 and database traces to attribute the work seen in this application. [Node.js event loop and worker pool](https://nodejs.org/learn/asynchronous-work/dont-block-the-event-loop)

The independent 100-client V8 diagnostic reproduced 93.3% of one core and 0.822 event-loop utilization. All 2,592 requests returned HTTP 200. It recorded 4,536 user lookups across 324 iterations, exactly 14 lookups per eight-request iteration. Six calls passed through both the app's subscription feature guard and the router's own authentication guard. This repeats JWE/JWT verification, synchronous HKDF, and Mongoose user hydration. The V8 profile attributed about 1,214 ms of self-samples to the MongoDB driver, 926 ms to Mongoose, 417 ms to BSON, 352 ms to crypto and 144 ms to JOSE. HTTP JSON serialization plus send took 0.30 ms p95 in that mix, so it explains little of the 290 ms server p95 there. The instrumented diagnostic uses a different generator and a short duration. Its timing serves attribution, separate from the k6 capacity result.

| Isolated request diagnostic | Empty account server p95 | Populated account server p95 | Mongo commands / request | Populated HTTP response |
|---|---:|---:|---:|---:|
| Auth context | 5.0 ms | 6.5 ms | 3 | 800 B |
| Progress, 7 days | 12.2 ms | 57.8 ms | 5 | 16,382 B |
| Progress, 90 days | 12.1 ms | 67.3 ms | 5 | 16,383 B |
| Study-plan list | 11.7 ms | 22.4 ms | 5 | 207,896 B |

Both progress ranges counted all 1,500 seeded quiz attempts and read all 120 lesson results. Existing owner indexes were used. A projection experiment reduced the BSON size of the quiz data used to produce the summary from 972,750 to 132,750 bytes, an 86.4% reduction in transferred document fields for this fixture. The current-plan and plan-list queries examined 180 documents each and performed a blocking sort. With explicit hints to candidate owner/date indexes on the disposable database, the latest-plan query examined 6 documents, the list examined 50, and the sort disappeared from both plans. These are execution-plan and payload measurements. The deployment's write overhead and route throughput with the changes remain unmeasured.

[Route timings and explain plans](../../tests/load/.local/diagnostics/2026-12-11T18-12-49.552Z-routes.json) · [100-client V8 CPU profile](../../tests/load/.local/diagnostics/2026-12-11T18-12-49.552Z-100-client-mix.cpuprofile)

## Shared school network authentication

Fifty independent students with cost-12 bcrypt hashes sent concurrent logins through one source address. Thirty succeeded and 20 received HTTP 429, matching the baseline counts. Rejected responses carried a 900-second Retry-After. Accepted p95 was 1,904 ms versus 1,809 ms in the prior k6 spike. Express used 359% of one logical core versus 349% previously during the login burst. The different generators limit attribution of the timing change. One previously signed-in student still reached the authenticated account endpoint and received HTTP 200. The policy remained in force for the entire run.

[Shared-network fixture results](../../tests/load/.local/diagnostics/2026-12-11T18-13-13.167Z-school.json) · [December 11 login comparator](LOGIN_CONCURRENCY_REPORT.md)

## Mobile touchscreen fix and student persistence

The fixed-position restore chip could cover Send. A saved visible teacher position could also cover the editor in a short mobile viewport. The first fix reserved the composer based on its initial position, but two widths still failed when scrolling moved the composer into view without resizing it. The final fix tracks the mounted composer and refreshes usable space on relevant scrolling, resizing and visual viewport changes.

| Recorded touchscreen snapshot | 320×680 | 390×844 | 412×915 |
|---|---|---|---|
| December 11 | Failed editor tap | Failed Send tap | Failed Send tap |
| First fix | Failed editor tap | Passed | Failed Send tap |
| Final fix | Passed | Passed | Passed |

The final three students each sent with the teacher shown and hidden, and the Send button received trusted touch events. Each student verified both saved tutor messages and exactly one quiz submission after reload. The final tap-to-mock-completion samples ranged from 143 to 216 ms. The dedicated baseline reproduced obstructed touch targets, so it provided no comparable successful tap timings. The updated six-session browser workflow also passed 6/6 with touch taps on mobile and pointer clicks on desktop. Login-to-dashboard p95 was 542 ms versus 599 ms in the December 11 browser run. These are small samples and the interaction method changed.

[Baseline touchscreen failures](../../tests/load/.local/touch-baseline-20261211-181322-490/html/index.html) · [First fix with two remaining failures](../../tests/load/.local/touch-mobile-touch-fixed-20261211-181345-913/html/index.html) · [Final Playwright report and recordings](../../tests/load/.local/touch-mobile-touch-final-20261211-182607-271/html/index.html) · [Six-session result](../../tests/load/.local/mobile-touch-final/.local/load-testing/browser-2026-12-11T18-26-30-214Z/stage-6.json) · [Reproduction and code notes](MOBILE_TOUCH.md)

## Database failure recovery and real-service readiness

The database outage left committed progress intact. A write during the outage failed after 5,034 ms, the first successful read returned 643 ms after MongoDB restart began, and the replacement Express worker accepted a new login and returned saved progress in 980 ms. The root's HTTP 200 during the outage shows why dependency readiness needs a separate check. The original baseline measured load recovery and simulated AI failures. This follow-up adds the first database and Express interruption timings. Real inference, RAG, video rendering, TTS and STT remain blocked on the corresponding real providers or prepared assets. [Recovery and media results](RECOVERY_MEDIA.md)

## Recommended fixes in priority order

1. Resolve the verified identity once per request and keep subscription and resource authorization checks intact. Rerun the same eight-route workload and compare user-query counts, CPU and the full latency distribution.
2. Define the intended semantics of the progress date selector, then use the selected date range, field projection and bounded aggregation where appropriate. Test the candidate study-plan indexes against representative histories and measure write overhead.
3. Add a dependency readiness check and a controlled failure response for database-dependent operations. Verify retry behavior through the same outage fixture.
4. Evaluate the school's shared-address login policy with verified network topology. Preserve source protections, account protections and bcrypt cost, and use staging tests with legitimate concurrent arrivals and abusive attempts before changing the policy.
5. Investigate the first-window tail and sampled heap change using GC telemetry and longer representative staging data. Measure worker scaling after reducing redundant application work.
