# Login concurrency

Each spike was a separate fresh Express process with one real attempt per synthetic account. The times below are for HTTP 200 logins. Requests/s includes HTTP 429 and uses the full k6 scenario duration.

| Simultaneous attempts | 200 | 429 | Success | Requests/s | Accepted p50 / p95 / p99 ms | Express core % | Peak RSS MiB |
|---:|---:|---:|---:|---:|---|---:|---:|
| 1 | 1 | 0 | 100% | 4.29 | 231 / 231 / 231 | 70 | 109 |
| 10 | 10 | 0 | 100% | 13.06 | 524 / 760 / 762 | 300 | 112 |
| 25 | 25 | 0 | 100% | 14.66 | 1,450 / 1,471 / 1,648 | 338 | 112 |
| 50 | 30 | 20 | 60% | 26.10 | 1,682 / 1,809 / 1,911 | 349 | 89 |

No unexpected statuses occurred. The 50-attempt spike returned authentication-specific 429 responses with Retry-After. MongoDB queries totaled three per accepted login and connections moved from 22 to 24 in that spike. Median isolated native bcrypt verification was 191 ms at cost 12.

The gradual 150 ms arrival-spacing run matched the acceptance counts at every stage. P95 accepted timings at 1, 10, 25, and 50 attempts were 267, 287, 223 and 223 ms. Its 50-attempt wave achieved 6.80 attempted requests/s over the whole interval. Spreading traffic substantially reduced password-verification contention and still hit the per-IP quota. At 50, both waves failed the 99% valid-login target. The highest passing tested spike was 25. Login waves at 100, 250, 500, 1,000 and 2,000 were withheld after the hard policy limit.

[Spike results](../../tests/load/.local/baseline/.local/load-testing/load-api-2026-12-11T17-20-26-541Z.json) · [Gradual results](../../tests/load/.local/baseline/.local/load-testing/load-api-2026-12-11T17-28-01-794Z.json)
