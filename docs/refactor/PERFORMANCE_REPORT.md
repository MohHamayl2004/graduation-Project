# Performance report

Values compare the retained baseline with the final local outputs. Browser timings are cold-context observations of locally served builds with external requests intercepted. HTTP numbers cover 30 warmed requests to the real root endpoint on loopback for each server, with temporary MongoDB.

| Metric | Baseline | Optimized result |
| --- | ---: | ---: |
| Main JS, minified | 1,752.93 kB | 500.55 kB |
| Main JS, gzip | 527.15 kB | 156.13 kB |
| Landing encoded JS | 527,176 bytes | 154,917 bytes |
| Desktop landing load | 243.8 ms | 72.4 ms |
| Tablet landing load | 218.9 ms | 51.8 ms |
| Phone landing load | 192.8 ms | 55.4 ms |
| Backend start to first root response | 2,424 ms | 1,511 ms |
| Root request median | 15.33 ms | 15.54 ms |
| Root request p95 | 16.22 ms | 16.38 ms |
| Backend working set after sample | 100.0 MiB | 106.4 MiB |
| Duplicated lines, jscpd | 6.93%, 86 clone pairs | 6.86%, 84 clone pairs |
| Circular imports, dependency-cruiser | 1 | 0 |

Route splitting moved textbook and tutor code out of the entry graph. Startup sampling and working-set measurements are diagnostic snapshots. They do not establish throughput or GPU performance. The Boosthis connector was unavailable because its account billing was paused.
