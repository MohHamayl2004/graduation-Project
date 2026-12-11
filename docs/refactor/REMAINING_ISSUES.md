# Remaining issues and verification gaps

- The private AI submodule was empty. Both configured FAISS artifacts, `Nipras_Ai_Models/vector_db/nipras.index` and `metadata.json`, were unavailable. Actual OCR, embeddings, index coverage, citations and grounded Arabic answers require the corpus and compatible model runtime.
- Local Qwen 3.5 0.8B successfully streamed through the tutor adapter but gave an incorrect answer to a synthetic Arabic math question. The configured 9B model and the external GPU endpoint were not exercised. The test did not alter the application's default model.
- Cloud media generation, real YouTube playback, vendor speech APIs and real student data were outside the isolated verification.
- Docker Desktop's Linux engine was unavailable. Deployment scripts received shell syntax validation, and the actual Express entry point ran on loopback. GitHub Actions was added locally and has not run in GitHub.
- The historical signing-key candidate requires an owner decision and rotation if used. Production configuration was kept outside evaluation.
- The report covers measured page starts and a root HTTP fixture. More device and hardware-GPU measurements, longer sessions, and additional protected-page interaction and accessibility journeys remain to be completed.
