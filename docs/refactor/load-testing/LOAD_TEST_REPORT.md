# Reproduce the NIPRAS load tests

The runners start their own Express server and disposable MongoDB replica set on loopback. The API process receives a generated signing key and a local tutor double. Browser contexts each log in as a separate synthetic student. Playwright blocks external requests and uses a same-origin API proxy. k6 disables usage reporting and redirects, and accepts only numeric loopback origins.

## Prerequisites

- Run `npm ci` and `npm ci --prefix backend`.
- Install the MongoDB fixture launcher in an ignored directory with `npm install --prefix .local/refactor-tools --no-audit --no-fund --ignore-scripts mongodb-memory-server@12.0.0`.
- Supply an installed MongoDB executable with `MONGOMS_SYSTEM_BINARY`, or set `MONGOMS_DOWNLOAD_DIR` to the cached binary directory. The runner never downloads MongoDB.
- Install the official standalone k6 binary and set `NIPRAS_K6_PATH`. The Windows runner also detects the audit's ignored installation.
- Set `CHROME_PATH` for installed Chrome, or install Playwright's Chromium. Use Chrome if the bundled Chromium lacks MP4 support. Run `npm run build:quality` before browser testing.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run load:api -- login` | Real login waves and a classroom spike under the existing IP limit. |
| `npm run load:api -- normal` | Paced authenticated API activity and mock tutor streams. |
| `npm run load:browser` | Real browser journey with login, catalog, book, video, checkpoint, quiz, progress, mock tutor and logout. |
| `npm run load:qwen` | Real local CPU streaming using the cached Qwen 3.5 0.8B model with cloud disabled. The runner never pulls a model. |

Run the API, Playwright and Qwen measurements sequentially on a quiet machine. The Playwright stage list defaults to 1, 3 and 6. Set `BROWSER_LOAD_STAGES` for up to four increasing stages bounded at ten users and `BROWSER_THINK_MS` for 250–3000 ms of think time. Each browser journey has a 90-second timeout. A stage stops progression after any failed journey or a login-to-dashboard p95 above three seconds.

Set `QWEN_LOAD_STAGES` for bounded increasing waves from one to twenty concurrent requests. The CPU test stops increasing traffic at the first error, a time to first token p95 above five seconds, a completion p95 above ten seconds, or the memory watchdog limit. It verifies an observable client disconnect and a new request afterward.

Browser results and failure artifacts are in `.local/load-testing/browser/`. Ollama outputs are in `.local/load-testing/ollama/`. Browser traces can contain synthetic session tokens. Use summary files for sharing results.

[Official k6 installation](https://grafana.com/docs/k6/latest/set-up/install-k6/) · [k6 thresholds](https://grafana.com/docs/k6/latest/using-k6/thresholds/) · [k6 dropped iterations](https://grafana.com/docs/k6/latest/using-k6/scenarios/concepts/dropped-iterations/) · [Playwright contexts](https://playwright.dev/docs/browser-contexts)
