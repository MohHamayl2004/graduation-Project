# Confirmed bugs

| Severity | Finding | Status and evidence |
| --- | --- | --- |
| High | Uploaded material bytes were served outside the owner checks used for their metadata. | Owner checks now cover downloads at the existing URL. Supertest and Multer exercise authentication, ownership, and filesystem responses with disposable fixtures. |
| High | Repeat study-plan generation could return a different mastery snapshot than the original response. | Both responses now serialize hydrated snapshots consistently. Reproduced and fixed on loopback MongoDB. |
| High | A tutor disconnect before upstream headers could retain a student's request slot and leave generation active. | Listener lifetime covers the entire request. Automated mocked-upstream disconnect and retry checks reproduce the former failure. |
| Medium | A tutor model startup timeout returned a generic server error. | The API reports 504 and its stable AI timeout code, verified against an isolated upstream double. |
| Medium | Malformed and oversized JSON produced generic API errors. | Express integration tests verify 400 and 413. |
| Medium | The interactive video could silently hang when the YouTube iframe API failed. | Script load failures reach the error UI, time out, and permit a later load. Playwright reproduced the original failure. |
| Medium | The compact textbook secant graph overflowed at 360×640. | Compact spacing was adjusted while preserving the graph and controls. See the latest browser run in the test report. |
| Medium | Some logo links exposed an accessible name without their visible brand, and mobile signup missed a primary landmark and heading. | The three public pages now expose the brand name, sensible heading levels and a signup main region. Playwright runs axe against these routes. |
| Medium | The first account-menu click could miss after mouse focus expanded the collapsed desktop sidebar during activation. | Keyboard focus still expands the rail. Pointer focus no longer moves the target mid-click. Playwright reproduces the gesture and checks sign-out. |
| Medium | The Python RAG adapter mishandled env-only configuration and could report a differently named model as ready. | Mocked unit tests cover environment settings, model selection and health checks. Live retrieval is blocked by the absent index. |
| Low | Floating teacher provider and component formed an import cycle. | The lazy component receives its provider value directly. |
| Low | The book test assumed every sidebar width change resizes a height-limited spread. | It now measures the new stage bounds and verifies that the spread fits them. The production sizing rule is exercised at desktop and mobile sizes. |
