# Mobile tutor touch regression

The December 11 browser replay exercised the tutor at 390×844. In the recorded failure, the fixed bottom-left **Show teacher** chip overlapped **Send question**. Both elements accepted pointer input and the chip was in a higher stacking layer. A saved visible teacher position could also reach the bottom of that viewport.

The mobile tutor uses the mounted composer wrapper to position the restore chip and keep the floating teacher above the composer. The bound reserves the composer's height against the visible viewport when the composer extends below it. Composer resize, ancestor scroll, and visual viewport changes refresh the bound. It applies on the tutor route at widths below 1,024 CSS pixels. Automatic collision avoidance preserves the student's saved position.

## Reproduce

Run from the repository root using the local tools required by the existing load suite.

```powershell
& tests/load/mobile-touch.ps1 -Snapshot baseline
& tests/load/mobile-touch.ps1 -Snapshot mobile-touch-final
```

The baseline command requires the archived December 11 snapshot locally. A fresh snapshot name captures the current working files. Each run writes its report, videos, trace archives, screenshots, geometry observations, and host samples under `tests/load/.local/touch-*`. The HTML report is under the run's `html` folder. The run's config identifies its snapshot digest.

The three parallel journeys use independent synthetic student accounts against a disposable MongoDB replica set. Chromium uses touch-enabled mobile emulation at 320×680, 390×844 and 412×915. The suite issues trusted touch pointer events and verifies tutor responses, saved chats, and account-specific quiz progress after reload. Tutor output comes from the local synthetic fixture. The browser run measures the app's interaction and persistence paths. It does not benchmark an external model or exercise physical devices.

Required Gemini delegation returned `model_unavailable` before authoring any files. The local implementation was therefore staged independently. See ignored run `.agents/runs/20261211-194114-84545353/result.json`.

## Recorded failures

| Snapshot | 320×680 | 390×844 | 412×915 |
|---|---|---|---|
| December 11 | Visible teacher intercepted editor tap | Hidden restore chip intercepted Send tap | Hidden restore chip intercepted Send tap |
| First fix | Visible teacher intercepted editor tap | Both touch paths and progress passed | Hidden restore chip intercepted Send tap |
| Final fix | Both touch paths and progress passed | Both touch paths, viewport shrink and progress passed | Both touch paths and progress passed |

At 390×844, the browser moved the partially offscreen Send button into view for the touch. The baseline Playwright action log identifies the restore chip as the interceptor after that movement. At 412×915, the restore chip also occupied the center of Send before the touch. The trace from the first fix shows the composer opened below the visual viewport before automation brought it onscreen. A resize-only observer retained the initial top after that movement, even though the user could now see the controls.

[December 11 reproduction](../../tests/load/.local/touch-baseline-20261211-181322-490/html/index.html) · [First-fix failures and 390px pass](../../tests/load/.local/touch-mobile-touch-fixed-20261211-181345-913/html/index.html)

## Final verification

Three concurrent students completed the full touch suite in 11.1 seconds. Each trusted Send tap opened an HTTP stream and completed the local tutor response in 143–216 ms. Each student's two messages and exactly one quiz attempt survived navigation and reload. The 390px test also shrank the viewport from 844px to 620px and confirmed the composer remained unobstructed.

| Viewport | Baseline login to dashboard, ms | Final login to dashboard, ms | Hidden Send to completion, ms | Visible Send to completion, ms |
|---|---:|---:|---:|---:|
| 320×680 | 651 | 558 | 143 | 216 |
| 390×844 | 645 | 682 | 197 | 169 |
| 412×915 | 660 | 557 | 210 | 176 |

The December 11 baseline had no completed Send action in this touch replay. Its prior six-session benchmark completed through keyboard activation at a login-to-dashboard p50/p95/p99 of 460/599/599 ms. The updated six-session benchmark used native touch on mobile and click on desktop. All six passed at 450/542/542 ms. These small browser samples describe the observed runs.

The final snapshot digest was `986ca64b3c7e326e6cc73c7777bb04726c5a583488fbcba8524cb2eb8f001dcd`. Its production source differs from the archived baseline in five tutor and companion files.

[Final report with touchscreen recordings](../../tests/load/.local/touch-mobile-touch-final-20261211-182607-271/html/index.html) · [JSON and timing attachments](../../tests/load/.local/touch-mobile-touch-final-20261211-182607-271/results.json) · [Six-session replay evidence](../../tests/load/.local/mobile-touch-final/.local/load-testing/browser-2026-12-11T18-26-30-214Z/stage-6.json)
