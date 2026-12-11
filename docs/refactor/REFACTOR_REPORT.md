# Refactoring report

- Heavy protected tutor, textbook and assessment routes load on demand. The public route serves a smaller entry bundle.
- Both interactive video types share one fullscreen lifecycle. The player owns a fresh lesson session when the lesson changes. Native playback rejection and the iframe script lifecycle have explicit cleanup.
- The floating teacher remains lazy and shares one provider. The teacher component receives the current provider value without importing the provider.
- The study-plan contract returns identical snapshots on creation and idempotent replay. The tutor cleans up upstream requests before and after streaming begins.
- The API retains the material download URL while authenticating the owner and serving downloads as attachments.
- Mongoose 9 and the current MongoDB driver, React Router 7 and Vite 8 clear the targeted dependency advisories. The dependency upgrades are local and the updated runtime requirements are recorded in the package manifests.
- `npm run quality` runs Node tests, Python unit tests, the production build and the Playwright checks. Pull request CI additionally defines a temporary MongoDB service.
