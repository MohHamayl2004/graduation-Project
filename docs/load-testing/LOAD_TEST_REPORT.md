# Local load test report

Baseline measured on 2026-12-11 using real Express routes and an isolated MongoDB replica set. Authenticated API virtual users carried independent synthetic sessions, performed up to eight sequential requests per iteration and then paused for 750 ms. Login, browser recordings and mock tutor requests have separate measurements.

| Normal API stage | VUs | HTTP 200 / unexpected | Requests/s | p50 / p95 / p99 ms | Express core % | Express peak MiB | Mongo connections |
|---|---:|---|---:|---|---:|---:|---|
| 5 s | 1 | 56 / 0 | 9.96 | 5 / 14 / 26 | 6.0 | 118 | 21 to 21 |
| 5 s | 10 | 480 / 0 | 84.46 | 23 / 39 / 45 | 30.8 | 148 | 21 to 22 |
| 5 s | 25 | 1,000 / 0 | 172.91 | 47 / 75 / 81 | 45.3 | 214 | 22 to 27 |
| 5 s | 50 | 1,600 / 0 | 261.65 | 91 / 150 / 167 | 57.9 | 242 | 27 to 52 |
| 5 s | 100 | 2,400 / 0 | 370.76 | 167 / 271 / 294 | 83.8 | 317 | 52 to 95 |
| 75 s soak | 25 | 17,416 / 0 | 229.52 | 11 / 37 / 53 | 37.0 | 335 | 95 to 95 |
| 5 s recovery | 1 | 56 / 0 | 10.06 | 4 / 18 / 19 | 2.5 | 332 | 95 to 95 |

The 100-VU stage generated 7,541 MongoDB queries and 347 commands. The server connection count includes replica-set and driver connections. The k6 process peaked at 94 MiB RSS and MongoDB at 222 MiB in the baseline monitor. Host CPU averaged 14.8% and peaked at 50.2% over the monitored run. Express event-loop p95 increased from 16 ms at one VU to 45 ms at 100 VUs. The 75-second soak ended at 331 MiB RSS after starting at 309 MiB. This run does not establish a long-term memory trend.

| Follow-up stage | VUs | HTTP 200 / unexpected | Requests/s | p50 / p95 / p99 ms | Express core % | Express peak MiB | Mongo connections |
|---|---:|---|---:|---|---:|---:|---|
| 5 s stress | 250 | 3,626 / 0 | 517.73 | 398 / 676 / 760 | 106.3 | 339 | 100 to 102 |
| 120 s soak | 100 | 73,728 / 0 | 609.16 | 49 / 186 / 228 | 95.6 | 358 | 102 to 102 |
| 5 s recovery | 1 | 56 / 0 | 10.07 | 4 / 12 / 21 | 4.2 | 357 | 102 to 102 |

The 250-VU stage exceeded the 500 ms API limit, with study progress p95 at 753 ms and Express event-loop p95 at 109 ms. The runner stopped escalation. At 100 VUs, the worst covered endpoint p95 was 224 ms over the two-minute soak. That is the highest local level sustained for the measured duration. The soak started with warmed database connections after the stress wave. Throughput from the warm soak and the brief stress wave describes different test phases. Follow-up host CPU peaked at 36.7% and at least 10.44 GiB of RAM remained available. The Express process was near one core of CPU usage during the soak even though host CPU had room.

[Stress, warm soak and recovery raw results](../../tests/load/.local/baseline/.local/load-testing/load-api-2026-12-11T17-28-42-640Z.json) · [Follow-up host samples](../../tests/load/.local/normal-20261211-172842-528-host.jsonl)

The rate limit was first visible at 50 simultaneous login attempts. Twenty of those attempts received HTTP 429. A VU is an executing client, requests/s is a completed throughput measurement, simultaneous login attempts are one-shot arrivals, and concurrent tutor streams are a separate workload with its own queue.

The four-window headed rerun passed all journeys and 17 verified steps, including saved math-book progress, a physics experiment, a video checkpoint, persisted tutor history and the floating teacher menu. Its Playwright duration was 19.6 seconds. Viewports were tiled into a 1,280×752 desktop work area. This was a recorded demonstration with intentionally slowed interactions.

An extended four-window group passed all four journeys in 27.4 seconds. It verified study questionnaire persistence across refresh, an intentionally rejected password, an expired session rejected by the API followed by a fresh login, and one persisted quiz submission. The console captured the expected HTTP errors for the negative authentication cases. [Extended journeys report](../../tests/load/.local/visual-20261211-173253-902/html/index.html)

A separate headless replay uses real app controls and a fresh synthetic database at each stage. It verifies quiz and video checkpoint counts by reading the signed-in student's progress. The first three-user run exposed a mobile tutor overlay, which is recorded in the coordination report. The repeat uses the tutor button's keyboard activation path.

| Headless browser sessions | Passed / failed | Login to dashboard p50 / p95 / p99 ms |
|---:|---|---|
| 1 | 1 / 0 | 410 / 410 / 410 |
| 3 | 3 / 0 | 376 / 381 / 381 |
| 6 | 6 / 0 | 460 / 599 / 599 |

Each stage uses cold browser contexts with desktop and 390 px mobile viewports. The measurement starts when submitting the login form and ends once the dashboard heading is visible. All stages met the proposed 3-second readiness target. These small-sample percentiles describe the observed sessions. [One session](../../tests/load/.local/baseline/.local/load-testing/browser-2026-12-11T17-34-50-331Z/stage-1.json) · [Three sessions](../../tests/load/.local/baseline/.local/load-testing/browser-2026-12-11T17-34-50-331Z/stage-3.json) · [Six sessions](../../tests/load/.local/baseline/.local/load-testing/browser-2026-12-11T17-34-50-331Z/stage-6.json)

Separate 10-VU smoke profiles completed with zero unexpected responses. Light traffic reached 14.36 requests/s at 49 ms p95, and heavy traffic with mock tutor calls reached 156.82 requests/s at 83 ms p95. These profiles use different pacing and request counts. [Light raw results](../../tests/load/.local/baseline/.local/load-testing/load-api-2026-12-11T17-31-39-635Z.json) · [Heavy raw results](../../tests/load/.local/baseline/.local/load-testing/load-api-2026-12-11T17-32-10-357Z.json)

[k6 raw results](../../tests/load/.local/baseline/.local/load-testing/load-api-2026-12-11T17-20-26-541Z.json) · [Host samples](../../tests/load/.local/all-20261211-172026-418-host.jsonl) · [Headed rerun report](../../tests/load/.local/visual-20261211-172647-215/html/index.html) · [Initial headed reproduction traces](../../tests/load/.local/visual-20261211-172525-316/html/index.html)
