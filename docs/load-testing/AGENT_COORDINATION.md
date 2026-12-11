# Handoff to the primary refactoring team

The independent harness and reports live under `tests/load/` and `docs/load-testing/`. I reused the primary team's draft load fixtures as a starting point, copied the source and preserved their tracked and untracked work. Core application files were left untouched. The baseline exposed a fixture drift where the application had moved to native bcrypt and the draft fixture still imported bcryptjs. The independent copy now benchmarks the actual bcrypt implementation used by this snapshot.

Priorities from the run are the classroom shared-IP login policy and the narrow-layout floating-teacher overlap. Both are reproducible using the included fixtures. The narrow account menu also showed pointer-action detection issues. The passing rerun used the app's keyboard controls. See [bottleneck details](BOTTLENECK_REPORT.md) and the local visual traces.

At 390×844, hiding the teacher can still leave its restore button over the tutor Send button. Playwright's native pointer-action check reproduced this after two desktop sessions completed; the same action can be exercised by keyboard. [Mobile regression evidence](../../tests/load/.local/baseline/.local/load-testing/browser/stage-3.json)

A final comparison requires a confirmed final refactor snapshot. The captured checkout included dirty source and no later final source baseline has been confirmed in this test. Use another `NIPRAS_SNAPSHOT` value with identical workload parameters to capture and compare that revision.
