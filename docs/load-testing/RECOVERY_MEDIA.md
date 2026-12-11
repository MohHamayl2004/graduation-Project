# Isolated failure recovery and real media profiles

Tested on the December 11 snapshot with the production Express routes, a disposable single-member MongoDB replica set and a synthetic student. The failure test owns the processes it stops. It does not simulate production topology or failover.

## Recovery results

| Check | Observed outcome |
|---|---|
| Save progress before MongoDB stops | Page 2 persisted, HTTP 200 in 14 ms |
| Root endpoint while MongoDB is stopped | HTTP 200 in 9 ms |
| Write page 3 while MongoDB is stopped | HTTP 500 `INTERNAL_ERROR` in 5,034 ms |
| Restart MongoDB and read progress | Successful read 643 ms from restart initiation, with page 2 intact |
| Retry writing page 3 | HTTP 200 in 18 ms |
| Kill the owned Express worker | Old listener refused the next connection in 1 ms |
| Start a replacement worker and sign in again | Existing account resolved and page 3 read successfully 980 ms from restart initiation |

The December 11 report measured recovery from load and an AI fixture failure. No earlier database or process-outage timing was available for a direct before-and-after calculation. This test measured the underlying routes and persistence on that same snapshot. It creates a replacement listener and logs in again because the disposable worker creates a fresh signing key. It did not exercise a production restart supervisor or verify sticky sessions across a worker restart.

Prioritize a readiness probe that checks dependencies and can be distinguished from process liveness. Confirm the desired bounded DB timeout and response status for outage conditions. The observed 9 ms root response showed that the accepting process was up while dependent operations could fail after about five seconds.

[Raw failure injection results](../../tests/load/.local/baseline/.local/load-testing/failure-recovery-1797010943640.json)

## Real provider availability

| Profile | Result | Measurement when available |
|---|---|---|
| Inference | Blocked. The expected `qwen3.5-9b` model was absent from the inventory served by local Ollama. | Direct SSE latency to first token, completion latency and concurrent waves against the named model. |
| RAG | Blocked. No isolated retrieval provider was available. The local RAG service source and vector assets were absent. | Time to evidence arriving from the loaded index and complete grounded stream latency. Source arrival includes transport and queue time. |
| Video generation | Blocked. Local Hyperframes and the prepared lesson project were unavailable. | Real encoding and render time, throughput, and output duration and audio/video validation. The profile starts with prepared assets and excludes narration and storyboard generation. |
| TTS | Blocked. No isolated Fish speech provider was available. | Concurrent synthesis completion latency, success rate and audio bytes. |
| STT | Blocked. No isolated Qwen ASR provider was available. | Concurrent recognition latency, success rate and normalized reference matches with a synthetic Arabic speech clip. |

NIPRAS's [lesson video generator](../../scripts/generate-lesson-video.mjs) supports Qwen storyboard planning, Fish TTS narration preparation, and a Hyperframes render. The video profile exercises the exact renderer mode and settings from its `--render` branch against a disposable copy of the prepared project. It skips importing the application's dotenv configuration. The separate [batch unit renderer](../../scripts/video/renderUnit1.mjs) uses Chromium and FFmpeg and writes into `public/videos`. It was outside this isolated profile. The video assessment API generates checkpoint questions for existing videos. Neither producing those questions nor serving an existing MP4 measures video generation.

The December 11 AI baseline reports mock tutor timings. The real-only preflight produced no capacity measurement, so those earlier numbers have no real-provider result to compare against. The installed local Ollama inventory included models with 19–23 GB of weights, and the host had about 11 GiB of free physical memory during inspection. No replacement model was loaded during the shared audit.

[Raw real-provider preflight](../../tests/load/.local/baseline/.local/load-testing/real-media-1797011168982.json)

## Reproduce

To run recovery on the existing December 11 snapshot from PowerShell, set the same disposable fixture paths used by the benchmark runner.

```powershell
$env:NIPRAS_MONGOMS_MODULE=(Resolve-Path .local/refactor-tools/node_modules/mongodb-memory-server).Path
$env:MONGOMS_SYSTEM_BINARY=(Get-ChildItem .local/refactor-tools/mongodb-binaries -Filter *.exe | Select-Object -First 1).FullName
$env:NIPRAS_SNAPSHOT_SHA256=(Get-FileHash tests/load/.local/baseline-manifest.json).Hash
Copy-Item -LiteralPath tests/load/failure-recovery.mjs -Destination tests/load/.local/baseline/tests/load
Push-Location tests/load/.local/baseline
try { node tests/load/failure-recovery.mjs } finally { Pop-Location }
```

Run `node tests/load/real-media.mjs status` to check readiness without sending generation requests. Explicit profiles use `node tests/load/real-media.mjs <inference|rag|video|tts|stt>`. Configure a verified isolated real provider on an explicit IPv4 loopback port before running. Use the corresponding environment variables and lab-only API key below. The harness rejects redirects and cross-origin traffic.

| Profile | Configuration |
|---|---|
| Inference | `NIPRAS_MODEL_ORIGIN`, `NIPRAS_MODEL_ID`, optional `NIPRAS_MODEL_KEY` and `NIPRAS_MODEL_STAGES` |
| RAG | `NIPRAS_RAG_ORIGIN`, `NIPRAS_RAG_KEY`, provider with a loaded corpus and real inference |
| Video | Hyperframes at `.local/hyperframes`, a prepared project at `.local/unit1-video` or `NIPRAS_VIDEO_PROJECT`, and FFprobe on PATH or `FFPROBE_PATH` |
| TTS | `NIPRAS_REAL_TTS_ORIGIN`, optional `NIPRAS_REAL_TTS_KEY` and `NIPRAS_REAL_TTS_HEALTH_PATH` |
| STT | `NIPRAS_REAL_STT_ORIGIN`, optional `NIPRAS_REAL_STT_KEY` and `NIPRAS_REAL_STT_HEALTH_PATH`, `NIPRAS_STT_AUDIO_FILE` and `NIPRAS_STT_REFERENCE` |

For RAG, video, TTS and STT set `NIPRAS_REAL_MEDIA_STAGES` to a comma-separated list of increasing concurrent request counts, starting at 1. It defaults to one request. Status outputs and measurements live in `.local/load-testing` or `NIPRAS_MEDIA_OUTPUT`. Keep provider benchmarks separate from general API measurements on the shared host.
