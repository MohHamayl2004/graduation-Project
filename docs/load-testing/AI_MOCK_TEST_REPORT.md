# AI mock results

The mock emitted NDJSON on loopback with four active slots, a 24-request queue, and two 15 ms delays on a normal response. Results include the real Express relay and MongoDB conversation persistence. The mock is a Node fixture for the Python service's protocol and does not execute Python or measure Qwen.

| Concurrent tutor VUs | Successful / failed streams | Requests/s | Headers p95 ms | Completion p50 / p95 / p99 ms |
|---:|---:|---:|---:|---|
| 1 | 5 / 0 | 5.32 | 59 | 86 / 101 / 104 |
| 2 | 10 / 0 | 10.52 | 56 | 85 / 96 / 101 |
| 5 | 25 / 0 | 25.57 | 73 | 85 / 102 / 111 |
| 10 | 50 / 0 | 48.03 | 104 | 83 / 136 / 165 |
| 20 | 100 / 0 | 86.17 | 217 | 88 / 247 / 278 |

At 20 VUs, the mock maintained four active slots and queued 58 requests during that stage. Every stream completed. In the separate resilience run, HTTP 503 represented an unavailable provider, an HTTP 200 incomplete stream ended with an error event, and the pre-header timeout returned HTTP 504 in 6.04 s. A cancelled stream released the provider slot. The same student completed a new stream in 62 ms afterward. All eight slow requests completed. The four queued requests took about 529 ms versus 285 ms for the four initially active requests. History showed the expected messages per student, and a second account received HTTP 404 for the first student's chat.

The required local vector store and embedding environment were absent. Real curriculum retrieval and remote GPU inference remain unmeasured. The model runner supports a future separate SSE test with an explicitly configured endpoint.

[Capacity evidence](../../tests/load/.local/baseline/.local/load-testing/load-api-2026-12-11T17-20-26-541Z.json) · [Resilience evidence](../../tests/load/.local/baseline/.local/load-testing/resilience-1797010048819.json)
